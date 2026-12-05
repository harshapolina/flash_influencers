/** Waitlist management: queue, priority, invitations, admission (single and batch) and policy. */
import { Router } from "express";
import { z } from "zod";
import { UserModel, lean } from "../../db/models.js";
import type { User } from "../../db/types.js";
import { AdminUserModel, WaitlistEntryModel, WaitlistInvitationModel } from "../../admin/models.js";
import { audit } from "../../admin/audit.js";
import { maskEmail, pageParams, route } from "../../admin/http.js";
import { type AdminRequest, actorOf, hasPermission, requirePermission, requireStepUp } from "../../admin/session.js";
import { HttpError } from "../../services/txn.js";
import { approveApplication, ensureApplication, transitionApplication, notifyApplicationStatus } from "../../services/applications.js";
import { DEFAULT_POLICY, capacityOverview, getPolicy, setPolicy, type WaitlistPolicy } from "../../services/capacity.js";
import { type WaitlistEntry, WAITLIST_REASONS, queuePosition, returnToReview, sendInvitation, setEntryStatus } from "../../services/waitlist.js";

export const adminWaitlistRouter = Router();

async function loadEntry(id: string) {
  const entry = lean<WaitlistEntry | null>(await WaitlistEntryModel.findOne({ id }).lean());
  if (!entry) throw new HttpError(404, "Waitlist entry not found");
  return entry;
}

async function loadUser(id: string) {
  const user = lean<User | null>(await UserModel.findOne({ id }).lean());
  if (!user) throw new HttpError(404, "User not found");
  return user;
}

adminWaitlistRouter.get(
  "/",
  requirePermission("waitlist.read"),
  route<AdminRequest>(async (req, res) => {
    const q = z
      .object({
        status: z.enum(["open", "waiting", "invited", "admitted", "removed", "returned", "rejected", "all"]).optional().default("open"),
        role: z.enum(["brand", "creator"]).optional(),
        city: z.string().max(80).optional(),
        category: z.string().max(80).optional(),
        reason: z.string().max(40).optional(),
        page: z.coerce.number().optional(),
        pageSize: z.coerce.number().optional(),
      })
      .parse(req.query);
    const { page, pageSize, skip } = pageParams(q);
    const filter: Record<string, unknown> = {};
    if (q.status === "open") filter.status = { $in: ["waiting", "invited"] };
    else if (q.status !== "all") filter.status = q.status;
    if (q.role) filter.role = q.role;
    if (q.city) filter.cityKey = q.city.toLowerCase();
    if (q.category) filter.category = { $regex: `^${q.category.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" };
    if (q.reason && q.reason in WAITLIST_REASONS) filter.reason = q.reason;
    const [total, entries] = await Promise.all([
      WaitlistEntryModel.countDocuments(filter),
      WaitlistEntryModel.find(filter).sort({ priority: -1, enteredAt: 1 }).skip(skip).limit(pageSize).lean(),
    ]);
    const userIds = entries.map((e) => e.userId as string);
    const [users, invitations, reviewers] = await Promise.all([
      UserModel.find({ id: { $in: userIds } }).lean(),
      WaitlistInvitationModel.find({ userId: { $in: userIds } }).sort({ sentAt: -1 }).lean(),
      AdminUserModel.find({}, { id: 1, name: 1 }).lean(),
    ]);
    const userBy = new Map(users.map((u) => [u.id as string, lean<User>(u)]));
    const reviewerName = new Map(reviewers.map((r) => [r.id as string, r.name as string]));
    const sensitive = hasPermission(req, "users.read_sensitive");
    res.json({
      total,
      page,
      pageSize,
      reasons: WAITLIST_REASONS,
      entries: await Promise.all(
        entries.map(async (e) => {
          const entry = lean<WaitlistEntry>(e);
          const u = userBy.get(entry.userId);
          const invs = invitations.filter((i) => i.entryId === entry.id);
          return {
            ...entry,
            position: await queuePosition(entry),
            assignedReviewerName: entry.assignedReviewerId ? reviewerName.get(entry.assignedReviewerId) || null : null,
            user: u
              ? {
                  name: u.name,
                  email: sensitive ? u.email : maskEmail(u.email),
                  createdAt: u.createdAt,
                  onboardingDone: u.onboardingDone,
                  requirementsMet: Boolean(u.requirementsMet),
                  accountStatus: u.accountStatus || "restricted",
                  applicationStatus: u.applicationStatus || "draft",
                }
              : null,
            invitations: invs.map((i) => ({ id: i.id, status: i.status, sentAt: i.sentAt, expiresAt: i.expiresAt, acceptedAt: i.acceptedAt, resendCount: i.resendCount })),
          };
        }),
      ),
    });
  }),
);

adminWaitlistRouter.get(
  "/policy",
  requirePermission("waitlist.read"),
  route<AdminRequest>(async (_req, res) => {
    res.json(await capacityOverview());
  }),
);

const numberMap = z.record(z.string().max(80), z.number().int().min(0).max(1_000_000));
const policySchema = z.object({
  launchedCities: z.array(z.string().trim().min(1).max(80)).max(500),
  maxCreatorsPerCity: numberMap,
  maxBrandsPerCity: numberMap,
  defaultMaxCreatorsPerCity: z.number().int().min(0).nullable(),
  defaultMaxBrandsPerCity: z.number().int().min(0).nullable(),
  roleCapacity: z.object({ creator: z.number().int().min(0).nullable(), brand: z.number().int().min(0).nullable() }),
  categoryLimits: numberMap,
  invitationTtlHours: z.number().int().min(1).max(24 * 30),
  maxResends: z.number().int().min(0).max(10),
  batchSize: z.number().int().min(1).max(200),
});

adminWaitlistRouter.put(
  "/policy",
  requirePermission("waitlist.manage", "settings.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const parsed = policySchema.parse(req.body);
    const lower = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k.trim().toLowerCase(), v]));
    const policy: WaitlistPolicy = {
      ...DEFAULT_POLICY,
      ...parsed,
      launchedCities: parsed.launchedCities.map((c) => c.toLowerCase()),
      maxCreatorsPerCity: lower(parsed.maxCreatorsPerCity),
      maxBrandsPerCity: lower(parsed.maxBrandsPerCity),
      categoryLimits: lower(parsed.categoryLimits),
    };
    const before = await getPolicy();
    await setPolicy(policy);
    await audit({ actor: actorOf(req), action: "settings.waitlist_policy", category: "settings", before, after: policy, req });
    res.json({ policy });
  }),
);

adminWaitlistRouter.post(
  "/:id/priority",
  requirePermission("waitlist.manage"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ priority: z.number().int().min(0).max(100), priorityCategory: z.string().trim().max(40).optional(), reason: z.string().trim().min(5).max(500) }).parse(req.body);
    const entry = await loadEntry(req.params.id);
    if (!["waiting", "invited"].includes(entry.status)) throw new HttpError(422, "Only open entries can be re-prioritised.");
    await WaitlistEntryModel.updateOne({ id: entry.id }, { $set: { priority: body.priority, ...(body.priorityCategory ? { priorityCategory: body.priorityCategory } : {}) } });
    await audit({ actor: actorOf(req), action: "waitlist.priority", category: "waitlist", targetType: "user", targetId: entry.userId, before: { priority: entry.priority }, after: { priority: body.priority }, reason: body.reason, req });
    res.json({ ok: true });
  }),
);

adminWaitlistRouter.post(
  "/:id/assign",
  requirePermission("waitlist.manage"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ reviewerId: z.string().max(64).nullable() }).parse(req.body);
    const entry = await loadEntry(req.params.id);
    if (body.reviewerId && !(await AdminUserModel.exists({ id: body.reviewerId, status: "active" }))) throw new HttpError(400, "Choose an active administrator.");
    await WaitlistEntryModel.updateOne({ id: entry.id }, { $set: { assignedReviewerId: body.reviewerId || "" } });
    await audit({ actor: actorOf(req), action: "waitlist.assign", category: "waitlist", targetType: "user", targetId: entry.userId, after: { reviewerId: body.reviewerId }, req });
    res.json({ ok: true });
  }),
);

adminWaitlistRouter.post(
  "/:id/invite",
  requirePermission("waitlist.manage"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ resend: z.boolean().default(false) }).parse(req.body ?? {});
    const entry = await loadEntry(req.params.id);
    res.json(await sendInvitation({ entry, actor: actorOf(req), resend: body.resend, req }));
  }),
);

adminWaitlistRouter.post(
  "/:id/return",
  requirePermission("waitlist.manage"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ reason: z.string().trim().min(5).max(1000) }).parse(req.body);
    const entry = await loadEntry(req.params.id);
    if (!["waiting", "invited"].includes(entry.status)) throw new HttpError(422, "This entry is already closed.");
    res.json({ application: await returnToReview({ entry, actor: actorOf(req), reason: body.reason, req }) });
  }),
);

adminWaitlistRouter.post(
  "/:id/reject",
  requirePermission("waitlist.manage", "applications.reject"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ reason: z.string().trim().min(5).max(1000), userMessage: z.string().trim().max(1000).optional() }).parse(req.body);
    const entry = await loadEntry(req.params.id);
    if (!["waiting", "invited"].includes(entry.status)) throw new HttpError(422, "This entry is already closed.");
    const user = await loadUser(entry.userId);
    const app = await ensureApplication(user);
    const updated = await transitionApplication({ application: app, to: "rejected", actor: actorOf(req), action: "waitlist.reject", reason: body.reason, set: { decidedAt: new Date().toISOString(), decidedBy: req.admin!.id, userFacingReason: body.userMessage || "" }, req });
    await setEntryStatus(entry, "rejected", actorOf(req), body.reason);
    await WaitlistInvitationModel.updateMany({ entryId: entry.id, status: "sent" }, { $set: { status: "revoked" } });
    void notifyApplicationStatus(updated, body.userMessage);
    res.json({ application: updated });
  }),
);

async function admitOne(req: AdminRequest, entry: WaitlistEntry, expectedVersion?: number) {
  if (!["waiting", "invited"].includes(entry.status)) throw new HttpError(422, "This entry is already closed.");
  const user = await loadUser(entry.userId);
  const app = await ensureApplication(user);
  if (app.status !== "waitlisted") throw new HttpError(422, `Application is ${app.status}, not waitlisted.`);
  // Admission never bypasses verification: approveApplication enforces requirements and capacity.
  const result = await approveApplication({ application: app, expectedVersion: expectedVersion ?? app.version, actor: actorOf(req), canOverride: false, reason: "Admitted from waitlist", req });
  await WaitlistInvitationModel.updateMany({ entryId: entry.id, status: "sent" }, { $set: { status: "revoked" } });
  return result.application;
}

adminWaitlistRouter.post(
  "/:id/admit",
  requirePermission("waitlist.admit", "applications.approve"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ expectedVersion: z.number().int().min(0).optional() }).parse(req.body ?? {});
    const entry = await loadEntry(req.params.id);
    res.json({ application: await admitOne(req, entry, body.expectedVersion) });
  }),
);

/** Admits the next eligible users (requirements met) in priority order, up to the batch size and capacity. */
adminWaitlistRouter.post(
  "/admit-batch",
  requirePermission("waitlist.admit", "applications.approve"),
  route<AdminRequest>(async (req, res) => {
    const policy = await getPolicy();
    const body = z
      .object({ role: z.enum(["brand", "creator"]), city: z.string().max(80).optional(), limit: z.number().int().min(1).max(200).optional(), entryIds: z.array(z.string().max(64)).max(200).optional() })
      .parse(req.body);
    const limit = Math.min(body.limit ?? policy.batchSize, policy.batchSize);
    const filter: Record<string, unknown> = { role: body.role, status: { $in: ["waiting", "invited"] } };
    if (body.city) filter.cityKey = body.city.toLowerCase();
    if (body.entryIds?.length) filter.id = { $in: body.entryIds };
    const candidates = (await WaitlistEntryModel.find(filter).sort({ priority: -1, enteredAt: 1 }).limit(limit * 3).lean()).map((e) => lean<WaitlistEntry>(e));
    const results: { entryId: string; userId: string; ok: boolean; error?: string; code?: string }[] = [];
    let admitted = 0;
    for (const entry of candidates) {
      if (admitted >= limit) break;
      try {
        await admitOne(req, entry);
        admitted += 1;
        results.push({ entryId: entry.id, userId: entry.userId, ok: true });
      } catch (error) {
        const e = error as HttpError;
        results.push({ entryId: entry.id, userId: entry.userId, ok: false, error: e.message, code: e.code });
        if (e.code === "CAPACITY_REACHED" || e.code === "CITY_NOT_LAUNCHED") break;
      }
    }
    await audit({ actor: actorOf(req), action: "waitlist.admit_batch", category: "waitlist", meta: { role: body.role, city: body.city, admitted, attempted: results.length }, req });
    res.json({ admitted, results });
  }),
);
