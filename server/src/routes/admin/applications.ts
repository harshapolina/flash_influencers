/** Application review: queue, assignment, decisions, escalation and override approvals. */
import { Router } from "express";
import { z } from "zod";
import { UserModel, lean } from "../../db/models.js";
import type { User } from "../../db/types.js";
import { AdminUserModel, ApplicationModel, OverrideRequestModel } from "../../admin/models.js";
import { audit } from "../../admin/audit.js";
import { maskEmail, pageParams, route } from "../../admin/http.js";
import { type AdminRequest, actorOf, hasPermission, requirePermission, requireStepUp, stepUpFresh } from "../../admin/session.js";
import { HttpError } from "../../services/txn.js";
import {
  type Application,
  approveApplication,
  findApplicationById,
  notifyApplicationStatus,
  transitionApplication,
} from "../../services/applications.js";
import { addToWaitlist, type WaitlistReason, WAITLIST_REASONS } from "../../services/waitlist.js";
import { evaluateRequirements, overriddenKeysFor } from "../../services/verification.js";

export const adminApplicationsRouter = Router();

async function loadApp(id: string) {
  const app = await findApplicationById(id);
  if (!app) throw new HttpError(404, "Application not found");
  return app;
}

async function loadUser(id: string) {
  const user = lean<User | null>(await UserModel.findOne({ id }).lean());
  if (!user) throw new HttpError(404, "User not found");
  return user;
}

/** Reviewer-scoped admins can only act on applications assigned to them. */
function assertCanAct(req: AdminRequest, app: Application) {
  if (req.admin!.scope === "assigned" && app.assignedReviewerId !== req.admin!.id) {
    throw new HttpError(403, "This application isn't assigned to you.", "NOT_ASSIGNED");
  }
}

const versionBody = { expectedVersion: z.number().int().min(0) };
const reasonText = z.string().trim().min(5).max(2000);

adminApplicationsRouter.get(
  "/",
  requirePermission("applications.read"),
  route<AdminRequest>(async (req, res) => {
    const q = z
      .object({
        status: z.string().max(30).optional(),
        role: z.enum(["brand", "creator"]).optional(),
        assigned: z.enum(["me", "unassigned", "any"]).optional().default("any"),
        escalated: z.enum(["true", "false"]).optional(),
        city: z.string().max(80).optional(),
        page: z.coerce.number().optional(),
        pageSize: z.coerce.number().optional(),
      })
      .parse(req.query);
    const { page, pageSize, skip } = pageParams(q);
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status === "open" ? { $in: ["pending_review", "under_review", "info_required"] } : q.status;
    if (q.role) filter.role = q.role;
    if (q.city) filter.cityKey = q.city.toLowerCase();
    if (q.escalated) filter.escalated = q.escalated === "true";
    if (q.assigned === "me") filter.assignedReviewerId = req.admin!.id;
    if (q.assigned === "unassigned") filter.assignedReviewerId = { $in: [null, ""] };
    if (req.admin!.scope === "assigned" && q.assigned === "any") {
      filter.$or = [{ assignedReviewerId: req.admin!.id }, { assignedReviewerId: { $in: [null, ""] }, status: "pending_review" }];
    }
    const [total, apps] = await Promise.all([
      ApplicationModel.countDocuments(filter),
      ApplicationModel.find(filter).sort({ escalated: -1, submittedAt: 1 }).skip(skip).limit(pageSize).lean(),
    ]);
    const users = new Map((await UserModel.find({ id: { $in: apps.map((a) => a.userId) } }).lean()).map((u) => [u.id as string, lean<User>(u)]));
    const reviewers = new Map((await AdminUserModel.find({}, { id: 1, name: 1 }).lean()).map((r) => [r.id as string, r.name as string]));
    const sensitive = hasPermission(req, "users.read_sensitive");
    res.json({
      total,
      page,
      pageSize,
      applications: apps.map((a) => {
        const u = users.get(a.userId as string);
        return {
          id: a.id,
          userId: a.userId,
          role: a.role,
          status: a.status,
          version: a.version,
          escalated: Boolean(a.escalated),
          submittedAt: a.submittedAt,
          cityKey: a.cityKey,
          category: a.category,
          assignedReviewer: a.assignedReviewerId ? { id: a.assignedReviewerId, name: reviewers.get(a.assignedReviewerId as string) || "Unknown" } : null,
          user: u ? { name: u.name, email: sensitive ? u.email : maskEmail(u.email), avatarUrl: u.avatarUrl, accountStatus: u.accountStatus || "restricted", requirementsMet: Boolean(u.requirementsMet) } : null,
        };
      }),
    });
  }),
);

adminApplicationsRouter.get(
  "/overrides",
  requirePermission("applications.override"),
  route<AdminRequest>(async (_req, res) => {
    const pending = await OverrideRequestModel.find({ status: "pending" }).sort({ requestedAt: 1 }).lean();
    res.json({ overrides: pending });
  }),
);

adminApplicationsRouter.get(
  "/:id",
  requirePermission("applications.read"),
  route<AdminRequest>(async (req, res) => {
    const app = await loadApp(req.params.id);
    assertCanAct(req, app);
    const user = await loadUser(app.userId);
    const requirements = await evaluateRequirements(user, undefined, await overriddenKeysFor(user.id));
    const overrides = await OverrideRequestModel.find({ applicationId: app.id }).sort({ requestedAt: -1 }).lean();
    res.json({ application: app, requirements, overrideRequests: overrides });
  }),
);

adminApplicationsRouter.post(
  "/:id/assign",
  requirePermission("applications.assign"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ reviewerId: z.string().max(64).nullable(), ...versionBody }).parse(req.body);
    const app = await loadApp(req.params.id);
    if (body.reviewerId) {
      const reviewer = await AdminUserModel.findOne({ id: body.reviewerId, status: "active" }).lean();
      if (!reviewer) throw new HttpError(400, "Choose an active administrator.");
    }
    const updated = await ApplicationModel.findOneAndUpdate(
      { id: app.id, version: body.expectedVersion },
      { $set: { assignedReviewerId: body.reviewerId || "", assignedAt: new Date().toISOString() }, $inc: { version: 1 } },
      { new: true },
    ).lean();
    if (!updated) throw new HttpError(409, "This application changed. Reload and try again.", "STALE_VERSION");
    await audit({ actor: actorOf(req), action: "application.assign", category: "application", targetType: "user", targetId: app.userId, before: { reviewerId: app.assignedReviewerId }, after: { reviewerId: body.reviewerId }, meta: { applicationId: app.id }, req });
    res.json({ application: updated });
  }),
);

adminApplicationsRouter.post(
  "/:id/claim",
  requirePermission("applications.review"),
  route<AdminRequest>(async (req, res) => {
    const app = await loadApp(req.params.id);
    // Atomic: only claims if still unassigned.
    const updated = await ApplicationModel.findOneAndUpdate(
      { id: app.id, assignedReviewerId: { $in: [null, ""] } },
      { $set: { assignedReviewerId: req.admin!.id, assignedAt: new Date().toISOString() }, $inc: { version: 1 } },
      { new: true },
    ).lean();
    if (!updated) throw new HttpError(409, "Someone already claimed this application.", "ALREADY_ASSIGNED");
    await audit({ actor: actorOf(req), action: "application.claim", category: "application", targetType: "user", targetId: app.userId, meta: { applicationId: app.id }, req });
    res.json({ application: updated });
  }),
);

adminApplicationsRouter.post(
  "/:id/start-review",
  requirePermission("applications.review"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object(versionBody).parse(req.body);
    const app = await loadApp(req.params.id);
    assertCanAct(req, app);
    const updated = await transitionApplication({
      application: app,
      to: "under_review",
      expectedVersion: body.expectedVersion,
      actor: actorOf(req),
      action: "application.start_review",
      set: { reviewStartedAt: new Date().toISOString(), ...(app.assignedReviewerId ? {} : { assignedReviewerId: req.admin!.id, assignedAt: new Date().toISOString() }) },
      req,
    });
    void notifyApplicationStatus(updated);
    res.json({ application: updated });
  }),
);

adminApplicationsRouter.post(
  "/:id/request-info",
  requirePermission("applications.review"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ message: reasonText, items: z.array(z.string().max(80)).max(20).default([]), ...versionBody }).parse(req.body);
    const app = await loadApp(req.params.id);
    assertCanAct(req, app);
    const request = { id: `ir_${Date.now().toString(36)}`, message: body.message, items: body.items, requestedBy: req.admin!.id, requestedAt: new Date().toISOString() };
    const updated = await transitionApplication({
      application: app,
      to: "info_required",
      expectedVersion: body.expectedVersion,
      actor: actorOf(req),
      action: "application.request_info",
      reason: body.message,
      set: { userFacingReason: body.message },
      push: { infoRequests: request },
      req,
    });
    void notifyApplicationStatus(updated, body.message);
    res.json({ application: updated });
  }),
);

adminApplicationsRouter.post(
  "/:id/approve",
  requirePermission("applications.approve"),
  route<AdminRequest>(async (req, res) => {
    const body = z
      .object({
        ...versionBody,
        note: z.string().trim().max(2000).optional(),
        override: z.object({ requirementKeys: z.array(z.string().max(80)).min(1).max(30), reason: reasonText }).optional(),
      })
      .parse(req.body);
    const app = await loadApp(req.params.id);
    assertCanAct(req, app);
    if (body.override && !stepUpFresh(req)) throw new HttpError(403, "Confirm with your authenticator code to override requirements.", "STEP_UP_REQUIRED");
    const result = await approveApplication({
      application: app,
      expectedVersion: body.expectedVersion,
      actor: actorOf(req),
      canOverride: hasPermission(req, "applications.override"),
      override: body.override,
      reason: body.note,
      req,
    });
    if (result.pendingOverrideId) {
      return res.status(202).json({ pendingOverrideId: result.pendingOverrideId, message: "High-risk override sent to a second administrator for approval." });
    }
    res.json({ application: result.application });
  }),
);

adminApplicationsRouter.post(
  "/:id/reject",
  requirePermission("applications.reject"),
  route<AdminRequest>(async (req, res) => {
    const body = z
      .object({ ...versionBody, reason: reasonText, userMessage: z.string().trim().max(1000).optional(), allowReapply: z.boolean().default(false), reapplyAfterDays: z.number().int().min(0).max(365).default(30) })
      .parse(req.body);
    const app = await loadApp(req.params.id);
    assertCanAct(req, app);
    if (app.escalated && !hasPermission(req, "applications.override")) throw new HttpError(403, "Escalated applications need a senior administrator.", "ESCALATED");
    const now = new Date();
    const updated = await transitionApplication({
      application: app,
      to: "rejected",
      expectedVersion: body.expectedVersion,
      actor: actorOf(req),
      action: "application.reject",
      reason: body.reason,
      set: {
        decidedAt: now.toISOString(),
        decidedBy: req.admin!.id,
        escalated: false,
        userFacingReason: body.userMessage || "",
        allowReapply: body.allowReapply,
        reapplyAfter: body.allowReapply ? new Date(now.getTime() + body.reapplyAfterDays * 86400_000).toISOString() : "",
      },
      req,
    });
    void notifyApplicationStatus(updated, body.userMessage);
    res.json({ application: updated });
  }),
);

adminApplicationsRouter.post(
  "/:id/waitlist",
  requirePermission("applications.reject", "waitlist.manage"),
  route<AdminRequest>(async (req, res) => {
    const body = z
      .object({ ...versionBody, reason: z.enum(Object.keys(WAITLIST_REASONS) as [WaitlistReason, ...WaitlistReason[]]), note: z.string().trim().max(1000).optional(), priority: z.number().int().min(0).max(100).optional() })
      .parse(req.body);
    const app = await loadApp(req.params.id);
    assertCanAct(req, app);
    const user = await loadUser(app.userId);
    const result = await addToWaitlist({ user, reason: body.reason, note: body.note, priority: body.priority, expectedVersion: body.expectedVersion, actor: actorOf(req), req });
    res.json(result);
  }),
);

adminApplicationsRouter.post(
  "/:id/escalate",
  requirePermission("applications.review"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ ...versionBody, reason: reasonText }).parse(req.body);
    const app = await loadApp(req.params.id);
    assertCanAct(req, app);
    if (!["pending_review", "under_review", "info_required", "waitlisted"].includes(app.status)) throw new HttpError(422, "Only open applications can be escalated.");
    const now = new Date().toISOString();
    const updated = await ApplicationModel.findOneAndUpdate(
      { id: app.id, version: body.expectedVersion },
      {
        $set: { escalated: true, escalationReason: body.reason, updatedAt: now },
        $inc: { version: 1 },
        $push: { history: { from: app.status, to: app.status, by: req.admin!.id, byType: "admin", at: now, reason: `Escalated: ${body.reason}` } },
      },
      { new: true },
    ).lean();
    if (!updated) throw new HttpError(409, "This application changed. Reload and try again.", "STALE_VERSION");
    await audit({ actor: actorOf(req), action: "application.escalate", category: "application", targetType: "user", targetId: app.userId, reason: body.reason, meta: { applicationId: app.id }, req });
    res.json({ application: updated });
  }),
);

adminApplicationsRouter.post(
  "/:id/reopen",
  requirePermission("applications.review"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ ...versionBody, reason: reasonText }).parse(req.body);
    const app = await loadApp(req.params.id);
    let to: "pending_review" | "under_review";
    if (app.status === "rejected" || app.status === "withdrawn") {
      if (!hasPermission(req, "applications.reject")) throw new HttpError(403, "Missing applications.reject", "FORBIDDEN");
      to = "pending_review";
    } else if (app.status === "approved") {
      // Re-reviewing an approved user is high risk: senior permission + step-up.
      if (!hasPermission(req, "applications.override")) throw new HttpError(403, "Missing applications.override", "FORBIDDEN");
      if (!stepUpFresh(req)) throw new HttpError(403, "Confirm with your authenticator code to continue.", "STEP_UP_REQUIRED");
      to = "under_review";
    } else {
      throw new HttpError(422, "Only rejected, withdrawn or approved applications can be reopened.");
    }
    const updated = await transitionApplication({
      application: app,
      to,
      expectedVersion: body.expectedVersion,
      actor: actorOf(req),
      action: "application.reopen",
      reason: body.reason,
      set: { cycle: (app.cycle || 1) + (app.status === "approved" ? 0 : 1), userFacingReason: "" },
      // Re-review of an approved user also restricts marketplace access until decided.
      accountStatus: app.status === "approved" ? "restricted" : undefined,
      req,
    });
    void notifyApplicationStatus(updated);
    res.json({ application: updated });
  }),
);

/** Second administrator decides a pending high-risk override (maker-checker). */
adminApplicationsRouter.post(
  "/overrides/:id/decide",
  requirePermission("applications.override", "applications.approve"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ decision: z.enum(["approve", "reject"]), reason: reasonText, expectedVersion: z.number().int().min(0) }).parse(req.body);
    const request = await OverrideRequestModel.findOne({ id: req.params.id, status: "pending" }).lean();
    if (!request) throw new HttpError(404, "Override request not found or already decided.");
    if (request.requestedBy === req.admin!.id) throw new HttpError(403, "A different administrator must approve your override.", "SAME_ADMIN");
    const claimed = await OverrideRequestModel.updateOne(
      { id: request.id, status: "pending" },
      { $set: { status: body.decision === "approve" ? "approved" : "rejected", decidedBy: req.admin!.id, decidedAt: new Date().toISOString(), decisionReason: body.reason } },
    );
    if (claimed.modifiedCount !== 1) throw new HttpError(409, "Someone else just decided this override.");
    await audit({ actor: actorOf(req), action: `application.override_${body.decision}d`, category: "application", targetType: "user", targetId: request.userId as string, reason: body.reason, meta: { overrideRequestId: request.id, requestedBy: request.requestedBy }, req });
    if (body.decision === "reject") return res.json({ ok: true });
    const app = await loadApp(request.applicationId as string);
    try {
      const result = await approveApplication({
        application: app,
        expectedVersion: body.expectedVersion,
        actor: actorOf(req),
        canOverride: true,
        override: { requirementKeys: request.requirementKeys as string[], reason: request.reason as string },
        approvedOverride: { requestId: request.id as string, requestedBy: request.requestedBy as string },
        req,
      });
      res.json({ application: result.application });
    } catch (error) {
      // The approval didn't happen: put the request back so it can be retried.
      await OverrideRequestModel.updateOne({ id: request.id }, { $set: { status: "pending" }, $unset: { decidedBy: 1, decidedAt: 1, decisionReason: 1 } });
      throw error;
    }
  }),
);
