import { describe, expect, it } from "vitest";
import type { Transaction } from "../db/types.js";
import { walletOf } from "./wallet.js";

const tx = (amount: string, status = "Paid", desc = "Booking"): Transaction =>
  ({ id: amount + status + desc, desc, amount, status, createdAt: "2026-12-01T10:00:00Z" }) as Transaction;

describe("creator wallet", () => {
  it("goes below zero when commission is owed and reports it as dues", () => {
    const w = walletOf([tx("+₹1,000"), tx("−₹1,140", "Paid", "Commission due")]);
    expect(w.available).toBe(-140);
    expect(w.dues).toBe(140);
  });

  it("ignores money received directly and counts cleared dues as no income", () => {
    const w = walletOf([
      tx("+₹8,640", "Received directly"),
      tx("−₹140", "Paid", "Commission due"),
      tx("+₹140", "Paid", "Dues cleared"),
    ]);
    expect(w.available).toBe(0);
    expect(w.dues).toBe(0);
    expect(w.paidToDate).toBe(0);
  });

  it("flags a pending withdrawal", () => {
    const w = walletOf([tx("+₹2,000"), tx("−₹2,000", "Processing", "Withdrawal")]);
    expect(w.withdrawalPending).toBe(true);
    expect(w.available).toBe(0);
  });
});
