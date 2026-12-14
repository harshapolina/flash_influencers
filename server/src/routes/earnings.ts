import { Router } from "express";
import { nanoid } from "nanoid";
import { store } from "../db/store.js";
import type { Campaign, Transaction } from "../db/types.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { requireCapability } from "../services/accessPolicy.js";
import { fail, ok } from "../utils/http.js";
import { signedAmount, walletOf } from "../services/wallet.js";

export const earningsRouter = Router();

earningsRouter.use(requireAuth);


function enrichTransactions(txs: Transaction[], campaigns: Campaign[]) {
  return txs.map((tx) => {
    if (/bank transfer/i.test(tx.name)) {
      return {
        ...tx,
        brand: tx.brand || "Bank transfer",
        client: tx.client || "Your linked bank account",
        business: tx.business || "Withdrawal",
        campaignId: undefined,
      };
    }
    if (/orbitly|thehype/i.test(tx.name) || /fee/i.test(tx.status)) {
      return {
        ...tx,
        brand: tx.brand || "TheHype",
        client: tx.client || "TheHype",
        business: tx.business || tx.desc || "Platform fee",
        campaignId: undefined,
      };
    }

    const byId = tx.campaignId
      ? campaigns.find((campaign) => campaign.id === tx.campaignId)
      : undefined;
    const brandKey = (tx.brand || tx.name || "").toLowerCase();
    const byBrand = brandKey
      ? campaigns.find((campaign) => campaign.brand.toLowerCase() === brandKey)
      : undefined;
    const byBusiness = tx.business
      ? campaigns.find((campaign) => campaign.title.toLowerCase() === tx.business!.toLowerCase())
      : undefined;
    const byDesc = tx.desc
      ? campaigns.find((campaign) =>
          campaign.title.toLowerCase().includes(tx.desc.toLowerCase().split(" ")[0] || ""),
        )
      : undefined;
    const campaign = byId || byBusiness || byBrand || byDesc;

    return {
      ...tx,
      brand: tx.brand || campaign?.brand || tx.name,
      client: tx.client || (campaign ? `${campaign.brand} client team` : tx.name),
      business: tx.business || campaign?.title || tx.desc,
      campaignId: tx.campaignId || campaign?.id,
    };
  });
}

earningsRouter.get("/", async (req: AuthedRequest, res) => {
  if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
  const [txs, campaigns] = await Promise.all([
    store.listTransactions(req.user!.id),
    store.listCampaigns(),
  ]);
  const enriched = enrichTransactions(txs, campaigns);
  const now = new Date();
  const wallet = walletOf(enriched, now);

  const monthTotals = Array.from({ length: 6 }, () => 0);
  for (const tx of enriched) {
    const value = Math.abs(signedAmount(tx.amount));
    if (!value) continue;
    const when = new Date(tx.createdAt);
    const monthsAgo =
      (now.getFullYear() - when.getFullYear()) * 12 + (now.getMonth() - when.getMonth());
    if (monthsAgo >= 0 && monthsAgo < 6) {
      monthTotals[5 - monthsAgo] += value;
    }
  }
  const peak = Math.max(...monthTotals, 1);
  const chart = monthTotals.map((total) =>
    total <= 0 ? 10 : Math.max(14, Math.min(100, Math.round((total / peak) * 100))),
  );

  return ok(res, {
    available: wallet.available,
    dues: wallet.dues,
    earnedThisMonth: wallet.earnedThisMonth,
    pending: wallet.pending,
    paidToDate: wallet.paidToDate,
    sixMonthTotal: wallet.paidToDate,
    chart,
    transactions: enriched,
    withdrawn: wallet.withdrawalPending,
    withdrawalPending: wallet.withdrawalPending,
  });
});

earningsRouter.post("/withdraw", requireCapability("payouts.withdraw"), async (req: AuthedRequest, res) => {
  if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
  const wallet = walletOf(await store.listTransactions(req.user!.id));
  if (wallet.withdrawalPending) return fail(res, new Error("A withdrawal is already on its way"));
  if (wallet.available <= 0) return fail(res, new Error("Nothing available to withdraw"));
  await store.createTransaction({
    id: nanoid(),
    creatorUserId: req.user!.id,
    name: "Bank transfer",
    desc: "Withdrawal request",
    amount: `−₹${wallet.available.toLocaleString("en-IN")}`,
    status: "Pending",
    createdAt: new Date().toISOString(),
    brand: "Bank transfer",
    client: "Your linked bank account",
    business: "Withdrawal",
  });
  return ok(res, { ok: true, available: 0 });
});

/** Clears a minus balance (commission owed on directly-paid bookings). Demo payment until Razorpay is wired. */
earningsRouter.post("/settle", async (req: AuthedRequest, res) => {
  if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
  const { dues } = walletOf(await store.listTransactions(req.user!.id));
  if (dues <= 0) return fail(res, new Error("You don't owe anything"));
  await store.createTransaction({
    id: nanoid(),
    creatorUserId: req.user!.id,
    name: "TheHype",
    desc: "Dues cleared",
    amount: `+₹${dues.toLocaleString("en-IN")}`,
    status: "Paid",
    createdAt: new Date().toISOString(),
    brand: "TheHype",
    client: "TheHype",
    business: "Commission dues cleared",
  });
  return ok(res, { ok: true, cleared: dues });
});
