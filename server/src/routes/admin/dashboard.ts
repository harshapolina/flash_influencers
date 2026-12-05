import type { PipelineStage } from "mongoose";
/** Admin dashboard: every number comes from an aggregation over real records. */
import { Router } from "express";
import { z } from "zod";
import { BookingModel, CampaignModel, TransactionModel, UserModel } from "../../db/models.js";
import { AdminUserModel, ApplicationModel, AuditLogModel, SupportTicketModel, UserDocumentModel, WaitlistEntryModel } from "../../admin/models.js";
import { route } from "../../admin/http.js";
import { type AdminRequest, hasPermission, requirePermission } from "../../admin/session.js";
import { buildUserFilter, periodStarts, segmentDefinitions } from "../../admin/segments.js";
import { config } from "../../config.js";

export const adminDashboardRouter = Router();

const querySchema = z.object({
  role: z.enum(["brand", "creator"]).optional(),
  city: z.string().max(80).optional(),
  accountStatus: z.string().max(40).optional(),
  from: z.string().max(30).optional(),
  to: z.string().max(30).optional(),
});

const unavailable = (reason: string) => ({ value: null, unavailableReason: reason });

adminDashboardRouter.get(
  "/",
  requirePermission("analytics.read"),
  route<AdminRequest>(async (req, res) => {
    const q = querySchema.parse(req.query);
    const now = new Date();
    const base = buildUserFilter({ role: q.role, city: q.city, accountStatus: q.accountStatus, from: q.from, to: q.to }, now);
    const defs = segmentDefinitions(now);

    const facet: Record<string, PipelineStage.FacetPipelineStage[]> = {};
    for (const [key, def] of Object.entries(defs)) {
      facet[key] = [{ $match: def.filter as Record<string, unknown> }, { $group: { _id: "$role", n: { $sum: 1 } } }];
    }
    const [facetResult] = await UserModel.aggregate([{ $match: base }, { $facet: facet }]);
    const users: Record<string, { total: number; brand: number; creator: number; label: string; definition: string }> = {};
    for (const [key, def] of Object.entries(defs)) {
      const rows = (facetResult?.[key] || []) as { _id: string; n: number }[];
      const brand = rows.find((r) => r._id === "brand")?.n || 0;
      const creator = rows.find((r) => r._id === "creator")?.n || 0;
      users[key] = { total: brand + creator, brand, creator, label: def.label, definition: def.definition };
    }

    // Trends over the selected range (default: last 30 days).
    const p = periodStarts(now);
    const rangeFrom = q.from ? new Date(q.from).toISOString() : p.last30;
    const rangeTo = q.to ? new Date(`${q.to.slice(0, 10)}T23:59:59.999+05:30`).toISOString() : now.toISOString();
    const istDayOf = (field: string) => ({
      $dateToString: { date: { $dateFromString: { dateString: field, onError: null, onNull: null } }, format: "%Y-%m-%d", timezone: "Asia/Kolkata", onNull: "unknown" },
    });
    const istDay = istDayOf("$createdAt");
    const [registrations, decisions, geography, adminCount] = await Promise.all([
      UserModel.aggregate([
        { $match: { $and: [base, { createdAt: { $gte: rangeFrom, $lte: rangeTo } }] } },
        { $group: { _id: { day: istDay, role: "$role" }, n: { $sum: 1 } } },
        { $sort: { "_id.day": 1 } },
      ]),
      ApplicationModel.aggregate([
        { $match: { ...(q.role ? { role: q.role } : {}), ...(q.city ? { cityKey: q.city.toLowerCase() } : {}) } },
        { $unwind: "$history" },
        { $match: { "history.to": { $in: ["approved", "rejected", "waitlisted"] }, "history.at": { $gte: rangeFrom, $lte: rangeTo } } },
        {
          $group: {
            _id: { day: istDayOf("$history.at"), to: "$history.to" },
            n: { $sum: 1 },
          },
        },
        { $sort: { "_id.day": 1 } },
      ]),
      UserModel.aggregate([
        { $match: base },
        { $group: { _id: { city: { $ifNull: ["$cityKey", ""] }, role: "$role" }, n: { $sum: 1 } } },
        { $sort: { n: -1 } },
        { $limit: 60 },
      ]),
      AdminUserModel.countDocuments({ status: "active" }),
    ]);

    const geo = new Map<string, { city: string; brand: number; creator: number }>();
    for (const row of geography as { _id: { city: string; role: string }; n: number }[]) {
      const key = row._id.city || "";
      const entry = geo.get(key) || { city: key || "(no city on record)", brand: 0, creator: 0 };
      if (row._id.role === "brand") entry.brand += row.n;
      else entry.creator += row.n;
      geo.set(key, entry);
    }

    // Operations (not affected by the user filters).
    const bookingAgg = await BookingModel.aggregate([{ $group: { _id: { type: "$bookingType", status: "$status" }, n: { $sum: 1 }, value: { $sum: { $ifNull: ["$price", 0] } } } }]);
    const sumBookings = (pred: (r: { type: string; status: string }) => boolean) =>
      (bookingAgg as { _id: { type: string; status: string }; n: number; value: number }[]).filter((r) => pred(r._id)).reduce((a, r) => ({ n: a.n + r.n, value: a.value + r.value }), { n: 0, value: 0 });
    const completed = sumBookings((r) => r.status === "completed");
    const [campaignsTotal, campaignsActive, openTickets, pendingDocs, pendingApps, waitlistOpen, withdrawalsPending] = await Promise.all([
      CampaignModel.countDocuments({ source: { $ne: "booking" } }),
      CampaignModel.countDocuments({ source: { $ne: "booking" }, status: "active" }),
      SupportTicketModel.countDocuments({ status: { $in: ["open", "in_progress"] } }),
      UserDocumentModel.countDocuments({ status: { $in: ["pending_review", "under_review"] }, supersededBy: { $exists: false }, deletedAt: { $exists: false } }),
      ApplicationModel.countDocuments({ status: { $in: ["pending_review", "under_review"] } }),
      WaitlistEntryModel.countDocuments({ status: { $in: ["waiting", "invited"] } }),
      TransactionModel.countDocuments({ desc: "Withdrawal request", status: { $regex: "^pending$", $options: "i" } }),
    ]);
    const noProvider = "No payment provider is integrated. Bookings are not charged, so there are no provider-verified transactions.";
    const operations = {
      instantBookings: { value: sumBookings((r) => r.type === "instant").n },
      scheduledBookings: { value: sumBookings((r) => r.type !== "instant").n },
      pendingBookings: { value: sumBookings((r) => r.status === "pending").n },
      completedBookings: { value: completed.n },
      cancelledBookings: { value: sumBookings((r) => ["declined", "rejected"].includes(r.status)).n, definition: "Declined or rejected booking requests." },
      disputedBookings: { value: sumBookings((r) => r.status === "disputed").n, definition: "Bookings where the brand or creator raised an issue. Payment stays frozen until an admin decides." },
      campaignsTotal: { value: campaignsTotal, definition: "Campaigns published by brands (excludes per-booking briefs)." },
      campaignsActive: { value: campaignsActive },
      completedBookingValue: { value: completed.value, definition: "Sum of agreed prices on completed bookings (booking records, not payments)." },
      estimatedCommission: { value: Math.round((completed.value * config.platformFeeRate) / (1 + config.platformFeeRate)), definition: `Estimated: ${config.platformFeeRate * 100}% fee share of completed booking value. Not reconciled with a payment provider.` },
      successfulTransactions: unavailable(noProvider),
      failedTransactions: unavailable(noProvider),
      pendingPayments: unavailable(noProvider),
      refundRequests: unavailable("Refunds are not modelled yet."),
      pendingPayouts: { value: withdrawalsPending, definition: "Creator withdrawal requests recorded in the in-app ledger (not a payout provider)." },
      activeSupportTickets: { value: openTickets },
      pendingVerificationDocuments: { value: pendingDocs },
      pendingApplications: { value: pendingApps },
      openWaitlistEntries: { value: waitlistOpen },
    };

    const recentActivity = hasPermission(req, "audit.read")
      ? (await AuditLogModel.find({ actorType: "admin", category: { $ne: "auth" } }).sort({ seq: -1 }).limit(12).lean()).map((a) => ({
          id: a.id,
          at: a.at,
          actorId: a.actorId,
          action: a.action,
          targetType: a.targetType,
          targetId: a.targetId,
          result: a.result,
        }))
      : null;

    res.json({
      generatedAt: now.toISOString(),
      filters: q,
      users,
      administrators: { value: adminCount, definition: "Administrators with an active admin account." },
      ratio: { brands: users.brands.total, creators: users.creators.total },
      funnel: [
        { step: "Registered", value: users.all.total },
        { step: "Email verified", value: users.email_verified.total },
        { step: "Onboarding complete", value: users.onboarding_complete.total },
        { step: "Application submitted", value: users.all.total - users.not_submitted.total },
        { step: "Approved", value: users.approved.total },
      ],
      trends: {
        from: rangeFrom,
        to: rangeTo,
        registrations: (registrations as { _id: { day: string; role: string }; n: number }[]).map((r) => ({ day: r._id.day, role: r._id.role, count: r.n })),
        decisions: (decisions as { _id: { day: string; to: string }; n: number }[]).map((r) => ({ day: r._id.day, decision: r._id.to, count: r.n })),
      },
      geography: [...geo.values()].sort((a, b) => b.brand + b.creator - (a.brand + a.creator)).slice(0, 20),
      operations,
      recentActivity,
    });
  }),
);
