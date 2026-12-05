/** Audit trail, verification settings, bookings/campaigns/finance views, support tickets and privacy requests. */
import { Router } from "express";
import { z } from "zod";
import { BookingModel, CampaignModel, TransactionModel, UserModel, lean } from "../../db/models.js";
import type { User } from "../../db/types.js";
import { AuditLogModel, PrivacyRequestModel, SupportTicketModel, VerificationRequirementModel } from "../../admin/models.js";
import { audit, verifyAuditChain } from "../../admin/audit.js";
import { escapeRegex, pageParams, route } from "../../admin/http.js";
import { type AdminRequest, actorOf, requirePermission, requireStepUp } from "../../admin/session.js";
import { HttpError } from "../../services/txn.js";
import { DOCUMENT_TYPES, listRequirements, refreshVerificationFlags } from "../../services/verification.js";
import { anonymiseUser, changeAccountStatus } from "../../services/accountStatus.js";
import { notifyAccount } from "../../services/notify.js";
import { transactionsSupported } from "../../services/txn.js";
import { config } from "../../config.js";
import { store } from "../../db/store.js";
import { settleDispute } from "../bookings.js";

export const adminMiscRouter = Router();

/* ---------- Audit ---------- */

const auditQuery = z.object({
  action: z.string().max(80).optional(),
  category: z.string().max(40).optional(),
  actorId: z.string().max(64).optional(),
  targetId: z.string().max(64).optional(),
  result: z.enum(["success", "failure", "denied"]).optional(),
  from: z.string().max(30).optional(),
  to: z.string().max(30).optional(),
  page: z.coerce.number().optional(),
  pageSize: z.coerce.number().optional(),
});

function auditFilter(q: z.infer<typeof auditQuery>) {
  const filter: Record<string, unknown> = {};
  if (q.action) filter.action = { $regex: `^${escapeRegex(q.action)}`, $options: "i" };
  if (q.category) filter.category = q.category;
  if (q.actorId) filter.actorId = q.actorId;
  if (q.targetId) filter.targetId = q.targetId;
  if (q.result) filter.result = q.result;
  const at: Record<string, string> = {};
  if (q.from) at.$gte = new Date(q.from).toISOString();
  if (q.to) at.$lte = new Date(`${q.to.slice(0, 10)}T23:59:59.999+05:30`).toISOString();
  if (Object.keys(at).length) filter.at = at;
  return filter;
}

adminMiscRouter.get(
  "/audit",
  requirePermission("audit.read"),
  route<AdminRequest>(async (req, res) => {
    const q = auditQuery.parse(req.query);
    const { page, pageSize, skip } = pageParams(q, 200);
    const filter = auditFilter(q);
    const [total, events] = await Promise.all([AuditLogModel.countDocuments(filter), AuditLogModel.find(filter, { mac: 0 }).sort({ seq: -1 }).skip(skip).limit(pageSize).lean()]);
    res.json({ total, page, pageSize, events: events.map((e) => lean(e)) });
  }),
);

adminMiscRouter.get(
  "/audit/verify",
  requirePermission("audit.read"),
  route<AdminRequest>(async (req, res) => {
    const result = await verifyAuditChain();
    await audit({ actor: actorOf(req), action: "audit.verify", category: "security", meta: { ok: result.ok, checked: result.checked }, req });
    res.json(result);
  }),
);

adminMiscRouter.get(
  "/audit/export",
  requirePermission("audit.read", "users.export"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const q = auditQuery.parse(req.query);
    const events = await AuditLogModel.find(auditFilter(q), { mac: 0 }).sort({ seq: 1 }).limit(50_000).lean();
    await audit({ actor: actorOf(req), action: "audit.export", category: "export", meta: { filters: q, rows: events.length }, req });
    res.setHeader("Content-Type", "application/x-ndjson");
    res.setHeader("Content-Disposition", `attachment; filename="orbitly-audit-${new Date().toISOString().slice(0, 10)}.ndjson"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(events.map((e) => JSON.stringify(lean(e))).join("\n"));
  }),
);

/* ---------- Settings: verification requirements & system status ---------- */

adminMiscRouter.get(
  "/settings/requirements",
  requirePermission("applications.read"),
  route<AdminRequest>(async (_req, res) => {
    res.json({ requirements: await listRequirements(), documentTypes: DOCUMENT_TYPES });
  }),
);

adminMiscRouter.put(
  "/settings/requirements/:key",
  requirePermission("settings.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = z
      .object({
        mandatory: z.boolean(),
        active: z.boolean(),
        overridable: z.boolean(),
        highRisk: z.boolean(),
        validityDays: z.number().int().min(0).max(3650),
        businessTypes: z.array(z.string().trim().max(60)).max(20).default([]),
        reason: z.string().trim().min(5).max(500),
      })
      .parse(req.body);
    const before = await VerificationRequirementModel.findOne({ key: req.params.key }).lean();
    if (!before) throw new HttpError(404, "Requirement not found");
    if (before.kind === "email" && !body.mandatory) throw new HttpError(422, "Email verification can't be made optional.");
    const { reason, ...set } = body;
    await VerificationRequirementModel.updateOne({ key: req.params.key }, { $set: { ...set, updatedAt: new Date().toISOString(), updatedBy: req.admin!.id } });
    await audit({ actor: actorOf(req), action: "settings.requirement", category: "settings", targetType: "requirement", targetId: req.params.key, before, after: set, reason, req });
    // Requirement changes alter who is eligible: recompute affected users' flags.
    const affected = await UserModel.find({ role: before.role, applicationStatus: { $in: ["approved", "pending_review", "under_review", "waitlisted", "info_required"] } }, { id: 1 }).lean();
    for (const u of affected) await refreshVerificationFlags(u.id as string);
    res.json({ ok: true, recomputed: affected.length });
  }),
);

adminMiscRouter.get(
  "/settings/system",
  requirePermission("settings.manage"),
  route<AdminRequest>(async (_req, res) => {
    res.json({
      environment: config.isProduction ? "production" : "development",
      transactions: (await transactionsSupported()) ? "enabled (replica set)" : "unavailable (standalone MongoDB): critical updates use atomic version checks only",
      documentEncryptionKey: config.documentKey ? "configured" : config.isProduction ? "MISSING — uploads disabled" : "dev fallback key (not for production)",
      malwareScanner: config.clamavHost ? `clamd at ${config.clamavHost}` : config.allowUnscannedDocuments ? "not configured — uploads are marked not_scanned" : "not configured — uploads stay quarantined",
      smtp: config.smtp.host ? "configured" : "not configured (Ethereal test inbox or console)",
      sms: "not configured",
      paymentProvider: "not integrated",
      externalVerificationProviders: { gst: "not configured", pan: "not configured", digilocker: "not configured", liveness: "not configured", manualReview: "available" },
      demoLogin: config.allowDemoLogin ? "enabled" : "disabled",
      seedCatalogInSearch: config.allowSeedCatalog ? "enabled" : "disabled",
    });
  }),
);

/* ---------- Bookings, campaigns, finance (read-only) ---------- */

adminMiscRouter.get(
  "/bookings",
  requirePermission("bookings.read"),
  route<AdminRequest>(async (req, res) => {
    const q = z.object({ status: z.string().max(20).optional(), type: z.enum(["instant", "scheduled"]).optional(), userId: z.string().max(64).optional(), page: z.coerce.number().optional(), pageSize: z.coerce.number().optional() }).parse(req.query);
    const { page, pageSize, skip } = pageParams(q);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    if (q.type) filter.bookingType = q.type;
    if (q.userId) filter.$or = [{ brandUserId: q.userId }, { creatorUserId: q.userId }];
    const [total, bookings] = await Promise.all([BookingModel.countDocuments(filter), BookingModel.find(filter, { startOtpHash: 0 }).sort({ createdAt: -1 }).skip(skip).limit(pageSize).lean()]);
    res.json({ total, page, pageSize, bookings: bookings.map((b) => lean(b)) });
  }),
);

/** Settle a booking issue raised by a brand or creator: refund the brand or pay the creator. */
adminMiscRouter.post(
  "/bookings/:id/resolve",
  requirePermission("bookings.manage"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ outcome: z.enum(["refund", "release"]), reason: z.string().trim().min(5).max(1000) }).parse(req.body);
    const booking = await store.findBooking(req.params.id);
    if (!booking) throw new HttpError(404, "Booking not found");
    if (booking.status !== "disputed" || !booking.dispute) throw new HttpError(409, "This booking has no open issue. Refresh the list.");
    let saved;
    try {
      saved = await settleDispute(booking, body.outcome);
    } catch (error) {
      throw new HttpError(409, error instanceof Error ? error.message : "Couldn't settle this issue.");
    }
    await audit({
      actor: actorOf(req),
      action: body.outcome === "refund" ? "booking.dispute_refunded" : "booking.dispute_released",
      category: "finance",
      targetType: "booking",
      targetId: booking.id,
      reason: body.reason,
      meta: { raisedBy: booking.dispute.by, issue: booking.dispute.reason, price: booking.price },
      req,
    });
    res.json({ booking: lean(saved) });
  }),
);

adminMiscRouter.get(
  "/campaigns",
  requirePermission("campaigns.read"),
  route<AdminRequest>(async (req, res) => {
    const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
    const filter = { source: { $ne: "booking" } };
    const [total, campaigns] = await Promise.all([CampaignModel.countDocuments(filter), CampaignModel.find(filter).sort({ _id: -1 }).skip(skip).limit(pageSize).lean()]);
    res.json({ total, page, pageSize, campaigns: campaigns.map((c) => lean(c)) });
  }),
);

adminMiscRouter.get(
  "/finance",
  requirePermission("payments.read"),
  route<AdminRequest>(async (req, res) => {
    const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
    const [total, ledger] = await Promise.all([TransactionModel.countDocuments(), TransactionModel.find().sort({ createdAt: -1 }).skip(skip).limit(pageSize).lean()]);
    res.json({
      provider: null,
      notice:
        "No payment provider is integrated. These rows are the creators' in-app earnings ledger written by the app when a booking is marked complete — they are not provider-verified payments or payouts, and admins cannot mark anything as paid.",
      total,
      page,
      pageSize,
      ledger: ledger.map((t) => lean(t)),
    });
  }),
);

/* ---------- Support ---------- */

adminMiscRouter.get(
  "/support",
  requirePermission("support.manage"),
  route<AdminRequest>(async (req, res) => {
    const q = z.object({ status: z.string().max(20).optional(), page: z.coerce.number().optional(), pageSize: z.coerce.number().optional() }).parse(req.query);
    const { page, pageSize, skip } = pageParams(q);
    const filter = q.status ? { status: q.status } : { status: { $in: ["open", "in_progress"] } };
    const [total, tickets] = await Promise.all([SupportTicketModel.countDocuments(filter), SupportTicketModel.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(pageSize).lean()]);
    const users = new Map((await UserModel.find({ id: { $in: tickets.map((t) => t.userId) } }, { id: 1, name: 1, role: 1, accountStatus: 1 }).lean()).map((u) => [u.id as string, u]));
    res.json({ total, page, pageSize, tickets: tickets.map((t) => ({ ...lean<Record<string, unknown>>(t), user: users.get(t.userId as string) ? { name: users.get(t.userId as string)!.name, role: users.get(t.userId as string)!.role, accountStatus: users.get(t.userId as string)!.accountStatus || "restricted" } : null })) });
  }),
);

adminMiscRouter.post(
  "/support/:id/reply",
  requirePermission("support.manage"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ text: z.string().trim().min(1).max(4000), status: z.enum(["open", "in_progress", "resolved", "closed"]).optional() }).parse(req.body);
    const ticket = await SupportTicketModel.findOne({ id: req.params.id }).lean();
    if (!ticket) throw new HttpError(404, "Ticket not found");
    const now = new Date().toISOString();
    await SupportTicketModel.updateOne(
      { id: ticket.id },
      { $push: { messages: { from: req.admin!.name, fromType: "admin", text: body.text, at: now } }, $set: { status: body.status || "in_progress", assignedAdminId: req.admin!.id, updatedAt: now } },
    );
    await audit({ actor: actorOf(req), action: "support.reply", category: "support", targetType: "ticket", targetId: ticket.id as string, meta: { status: body.status }, req });
    const user = lean<User | null>(await UserModel.findOne({ id: ticket.userId }).lean());
    if (user) void notifyAccount(user, "Support replied", `We replied to your request "${ticket.subject}". Open the app to read it.`, `ticket:${ticket.id}:${now}`);
    res.json({ ok: true });
  }),
);

/* ---------- Privacy requests ---------- */

adminMiscRouter.get(
  "/privacy",
  requirePermission("privacy.manage"),
  route<AdminRequest>(async (_req, res) => {
    const requests = await PrivacyRequestModel.find().sort({ createdAt: -1 }).limit(200).lean();
    res.json({ requests: requests.map((r) => lean(r)) });
  }),
);

adminMiscRouter.post(
  "/privacy/:id/resolve",
  requirePermission("privacy.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ outcome: z.enum(["completed", "rejected"]), resolution: z.string().trim().min(5).max(2000) }).parse(req.body);
    const request = await PrivacyRequestModel.findOne({ id: req.params.id, status: "open" }).lean();
    if (!request) throw new HttpError(404, "Open request not found");
    const user = lean<User | null>(await UserModel.findOne({ id: request.userId }).lean());
    if (!user) throw new HttpError(404, "User not found");
    if (request.type === "deletion" && body.outcome === "completed") {
      if (user.accountStatus !== "deletion_pending") throw new HttpError(422, "The account is not pending deletion (the user may have cancelled).");
      await anonymiseUser(user, actorOf(req), body.resolution, req);
    } else if (request.type === "deletion" && body.outcome === "rejected" && user.accountStatus === "deletion_pending") {
      await changeAccountStatus({ user, to: user.applicationStatus === "approved" ? "active" : "restricted", actor: actorOf(req), reason: body.resolution, action: "privacy.deletion_declined", req });
    }
    await PrivacyRequestModel.updateOne({ id: request.id }, { $set: { status: body.outcome, resolvedAt: new Date().toISOString(), resolvedBy: req.admin!.id, resolution: body.resolution } });
    await audit({ actor: actorOf(req), action: `privacy.${request.type}_${body.outcome}`, category: "privacy", targetType: "user", targetId: request.userId as string, reason: body.resolution, req });
    if (request.type !== "deletion" || body.outcome !== "completed") {
      void notifyAccount(user, "Your privacy request was handled", `Your ${request.type.replace("_", " ")} request is ${body.outcome}. ${body.resolution}`, `privacy:${request.id}`);
    }
    res.json({ ok: true });
  }),
);
