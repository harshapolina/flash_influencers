import { store } from "../db/store.js";
import type { Transaction } from "../db/types.js";

export function signedAmount(amount: string) {
  const negative = /[-−]/.test(amount);
  const value = Number(String(amount).replace(/[^\d.]/g, "")) || 0;
  return negative ? -value : value;
}

/** Money the creator received straight from a brand: shown for the record, never withdrawable. */
export const isDirectReceipt = (tx: Pick<Transaction, "status">) => /received directly/i.test(tx.status);

/**
 * A creator's wallet. `available` can go below zero: that is commission owed on bookings the brand
 * paid directly ("minus balance"), and it must be cleared before accepting new bookings.
 */
export function walletOf(txs: Transaction[], now = new Date()) {
  let available = 0;
  let pending = 0;
  let paidToDate = 0;
  let earnedThisMonth = 0;
  let withdrawalPending = false;
  // Money taken out to the bank. It lowers the balance, but it is never commission owed to Orbitly.
  let withdrawn = 0;
  for (const tx of txs) {
    if (isDirectReceipt(tx)) continue;
    const value = signedAmount(tx.amount);
    const isPending = /pending|processing/i.test(tx.status);
    if (isPending && value > 0) {
      pending += value;
      continue;
    }
    if (isPending && value < 0) withdrawalPending = true;
    if (value < 0 && /withdraw/i.test(`${tx.desc} ${tx.name}`)) {
      withdrawn += value;
      continue;
    }
    available += value;
    if (value > 0 && !/dues cleared/i.test(tx.desc)) {
      paidToDate += value;
      const when = new Date(tx.createdAt);
      if (when.getMonth() === now.getMonth() && when.getFullYear() === now.getFullYear()) earnedThisMonth += value;
    }
  }
  // Dues come only from commission on directly paid bookings, never from a withdrawal.
  const dues = Math.round(Math.max(0, -available));
  available = dues > 0 ? -dues : Math.max(0, Math.round(available + withdrawn));
  return {
    available,
    dues,
    pending: Math.round(pending),
    paidToDate: Math.round(paidToDate),
    earnedThisMonth: Math.round(earnedThisMonth),
    withdrawalPending,
  };
}

export async function duesFor(creatorUserId: string) {
  return walletOf(await store.listTransactions(creatorUserId)).dues;
}
