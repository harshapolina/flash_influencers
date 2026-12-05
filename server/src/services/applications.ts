/**
 * The application review state machine. Every transition is validated against the table
 * below, applied with an atomic version check (so two admins can't both decide), mirrored
 * onto the user, recorded in the application history and the audit trail, and only then
 * notified.
 */
import { nanoid } from "nanoid";
import type { Request } from "express";
import { UserModel, lean } from "../db/models.js";
import type { AccountStatus, ApplicationStatus, User } from "../db/types.js";
import { ApplicationModel, OverrideRequestModel, WaitlistEntryModel } from "../admin/models.js";
import { audit, newAuditId, type AuditActor } from "../admin/audit.js";
import { HttpError, withTransaction } from "./txn.js";
import { cityKeyOf, reserveCapacity } from "./capacity.js";
import { evaluateRequirements, overriddenKeysFor, refreshVerificationFlags, unmetMandatory } from "./verification.js";
import { notifyAccount } from "./notify.js";

export const APPLICATION_TRANSITIONS: Record<ApplicationStatus, ApplicationStatus[]> = {
  draft: ["submitted", "withdrawn"],
  submitted: ["pending_review", "withdrawn"],
  pending_review: ["under_review", "info_required", "waitlisted", "rejected", "withdrawn"],
  under_review: ["approved", "rejected", "waitlisted", "info_required", "pending_review", "withdrawn"],
  info_required: ["pending_review", "rejected", "withdrawn"],
  waitlisted: ["pending_review", "approved", "rejected", "withdrawn"],
  approved: ["under_review"],
  rejected: ["pending_review"],
  withdrawn: ["pending_review"],
};

export function canTransition(from: ApplicationStatus, to: ApplicationStatus) {
  return APPLICATION_TRANSITIONS[from]?.includes(to) ?? false;
}

export type Application = {
  id: string;
  userId: string;
  role: "brand" | "creator";
  status: ApplicationStatus;
  version: number;
  cycle: number;
  cityKey?: string;
  category?: string;
  assignedReviewerId?: string;
  assignedAt?: string;
  submittedAt?: string;
  reviewStartedAt?: string;
  decidedAt?: string;
  decidedBy?: string;
  escalated?: boolean;
  escalationReason?: string;
  userFacingReason?: string;
  infoRequests: { id: string; message: string; items: string[]; requestedBy?: string; requestedAt: string; resolvedAt?: string }[];
  allowReapply?: boolean;
  reapplyAfter?: string;
  overrides: { requirementKeys: string[]; reason: string; by: string; approvedBy?: string; at: string; auditId?: string }[];
  history: { from: string; to: string; by?: string; byType: string; at: string; reason?: string; auditId?: string }[];
  createdAt: string;
  updatedAt: string;
};

export function userCity(user: Pick<User, "city" | "profile">) {
  if (user.city) return user.city;
  const profile = (user.profile || {}) as { location?: { city?: string }; fields?: Record<string, string>; city?: string };
  return profile.location?.city || profile.fields?.["Location Details:CITY"] || profile.fields?.["Location Details:LOCATION"] || profile.city || "";
}

export function userCategory(user: Pick<User, "role" | "profile">) {
  const profile = (user.profile || {}) as { industry?: string; fields?: Record<string, string> };
  const fields = profile.fields || {};
  if (user.role === "brand") return profile.industry || fields["Brand Details:INDUSTRY"] || fields["Business Details:INDUSTRY"] || "";
  return fields["Creator Category:CATEGORY"] || fields["Content Categories:CATEGORIES"] || "";
}

export async function findApplication(userId: string) {
  return lean<Application | null>(await ApplicationModel.findOne({ userId }).lean());
}

export async function findApplicationById(id: string) {
  return lean<Application | null>(await ApplicationModel.findOne({ id }).lean());
}

/** Applications are created lazily so legacy users get one the first time it's needed. */
export async function ensureApplication(user: User): Promise<Application> {
  const existing = await findApplication(user.id);
  if (existing) return existing;
  const now = new Date().toISOString();
  const city = userCity(user);
  const doc = {
    id: `app_${nanoid(12)}`,
    userId: user.id,
    role: user.role,
    status: user.applicationStatus || "draft",
    version: 0,
    cycle: 1,
    cityKey: cityKeyOf(city),
    category: userCategory(user),
    infoRequests: [],
    overrides: [],
    history: [],
    createdAt: now,
    updatedAt: now,
  };
  try {
    await ApplicationModel.create(doc);
    return doc as Application;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return (await findApplication(user.id))!;
    throw error;
  }
}

export type TransitionInput = {
  application: Application;
  to: ApplicationStatus;
  /** Required for admin actions: the version the admin was looking at. */
  expectedVersion?: number;
  actor: AuditActor;
  action: string;
  reason?: string;
  set?: Record<string, unknown>;
  push?: Record<string, unknown>;
  accountStatus?: AccountStatus;
  req?: Request;
};

export async function transitionApplication(input: TransitionInput): Promise<Application> {
  const { application: app, to } = input;
  if (!canTransition(app.status, to)) {
    throw new HttpError(422, `Cannot move an application from ${app.status} to ${to}`, "INVALID_TRANSITION");
  }
  if (input.expectedVersion !== undefined && input.expectedVersion !== app.version) {
    throw new HttpError(409, "This application changed since you opened it. Reload and try again.", "STALE_VERSION");
  }
  const now = new Date().toISOString();
  const auditId = newAuditId();
  const entry = { from: app.status, to, by: input.actor.id, byType: input.actor.type, at: now, reason: input.reason, auditId };

  const updated = await withTransaction(async (session) => {
    const doc = await ApplicationModel.findOneAndUpdate(
      { id: app.id, version: app.version, status: app.status },
      {
        $set: { status: to, updatedAt: now, ...(input.set || {}) },
        $inc: { version: 1 },
        $push: { history: entry, ...(input.push || {}) },
      },
      { new: true, session },
    ).lean();
    if (!doc) throw new HttpError(409, "Another administrator just changed this application. Reload and try again.", "CONCURRENT_UPDATE");
    await UserModel.updateOne(
      { id: app.userId },
      { $set: { applicationStatus: to, updatedAt: now, ...(input.accountStatus ? { accountStatus: input.accountStatus } : {}) } },
      { session },
    );
    return lean<Application>(doc);
  });

  await audit({
    id: auditId,
    actor: input.actor,
    action: input.action,
    category: "application",
    targetType: "user",
    targetId: app.userId,
    before: { applicationStatus: app.status, version: app.version },
    after: { applicationStatus: to, version: updated.version, ...(input.accountStatus ? { accountStatus: input.accountStatus } : {}) },
    reason: input.reason,
    meta: { applicationId: app.id },
    req: input.req,
  }).catch((error) => console.error("AUDIT WRITE FAILED after application transition", app.id, error));

  return updated;
}

const STATUS_COPY: Partial<Record<ApplicationStatus, { title: string; body: (reason?: string) => string }>> = {
  pending_review: { title: "Application received", body: () => "Your application is in the review queue. We'll let you know when it moves." },
  under_review: { title: "Application in review", body: () => "A reviewer has started looking at your application." },
  info_required: { title: "More information needed", body: (r) => `We need a little more before we can approve you: ${r || "see the app for details"}.` },
  waitlisted: { title: "You're on the waitlist", body: (r) => `Thanks for applying. You're on the waitlist${r ? ` (${r})` : ""}. We'll invite you as soon as there's room.` },
  approved: { title: "You're approved 🎉", body: () => "Your Orbitly account is approved. Marketplace features are now open." },
  rejected: { title: "Application not approved", body: (r) => `Your application was not approved${r ? `: ${r}` : ""}. Contact support if you have questions.` },
};

/** Sends the status notification once per application version (dedupe on retry). */
export async function notifyApplicationStatus(application: Application, reason?: string) {
  const copy = STATUS_COPY[application.status];
  if (!copy) return;
  const user = lean<User | null>(await UserModel.findOne({ id: application.userId }).lean());
  if (!user) return;
  await notifyAccount(user, copy.title, copy.body(reason), `app:${application.id}:v${application.version}`);
}

/** User finished onboarding: draft → submitted → pending_review. */
export async function submitApplication(user: User, req?: Request) {
  let app = await ensureApplication(user);
  const actor: AuditActor = { type: "user", id: user.id, roles: [user.role] };
  if (app.status === "draft") {
    app = await transitionApplication({ application: app, to: "submitted", actor, action: "application.submit", set: { submittedAt: new Date().toISOString(), cityKey: cityKeyOf(userCity(user)), category: userCategory(user) }, req });
  }
  if (app.status === "submitted") {
    app = await transitionApplication({ application: app, to: "pending_review", actor: { type: "system" }, action: "application.queue", req });
    void notifyApplicationStatus(app);
  }
  await refreshVerificationFlags(user.id);
  return app;
}

export type OverrideInput = { requirementKeys: string[]; reason: string };

/**
 * Approval: all mandatory requirements must be met, or explicitly overridden. Overrides of
 * high-risk requirements go to a second administrator (maker-checker) instead.
 */
export async function approveApplication(opts: {
  application: Application;
  expectedVersion: number;
  actor: Extract<AuditActor, { type: "admin" }>;
  canOverride: boolean;
  override?: OverrideInput;
  /** Set when a second admin approved a pending high-risk override request. */
  approvedOverride?: { requestId: string; requestedBy: string };
  reason?: string;
  req?: Request;
}): Promise<{ application?: Application; pendingOverrideId?: string }> {
  const { application: app } = opts;
  if (!["under_review", "waitlisted"].includes(app.status)) {
    throw new HttpError(422, "Start the review (or admit from the waitlist) before approving.", "INVALID_TRANSITION");
  }
  if (app.escalated && !opts.canOverride) {
    throw new HttpError(403, "This application is escalated. A senior administrator must decide it.", "ESCALATED");
  }
  const user = lean<User | null>(await UserModel.findOne({ id: app.userId }).lean());
  if (!user) throw new HttpError(404, "User not found");
  if (user.accountStatus === "blocked" || user.accountStatus === "deleted") {
    throw new HttpError(422, "Blocked or deleted accounts can't be approved.");
  }

  const results = await evaluateRequirements(user, undefined, await overriddenKeysFor(user.id));
  const unmet = unmetMandatory(results);
  let overrideRecord: Application["overrides"][number] | undefined;

  if (unmet.length) {
    const override = opts.override;
    if (!override) {
      throw new HttpError(422, "Mandatory verification requirements are not met.", "REQUIREMENTS_UNMET", {
        unmet: unmet.map((r) => ({ key: r.key, label: r.label, state: r.state })),
      });
    }
    if (!opts.canOverride) throw new HttpError(403, "You don't have permission to override requirements.", "FORBIDDEN");
    if (!override.reason || override.reason.trim().length < 10) throw new HttpError(400, "Give a documented reason (10+ characters) for the override.");
    const keys = new Set(override.requirementKeys);
    const uncovered = unmet.filter((r) => !keys.has(r.key));
    if (uncovered.length) {
      throw new HttpError(422, `Override does not cover: ${uncovered.map((r) => r.label).join(", ")}`, "REQUIREMENTS_UNMET");
    }
    const notOverridable = unmet.filter((r) => !r.overridable);
    if (notOverridable.length) {
      throw new HttpError(422, `These can't be overridden: ${notOverridable.map((r) => r.label).join(", ")}`, "NOT_OVERRIDABLE");
    }
    const highRisk = unmet.filter((r) => r.highRisk);
    if (highRisk.length && !opts.approvedOverride) {
      const request = {
        id: `ovr_${nanoid(10)}`,
        applicationId: app.id,
        userId: app.userId,
        requirementKeys: unmet.map((r) => r.key),
        reason: override.reason.trim(),
        requestedBy: opts.actor.id,
        requestedAt: new Date().toISOString(),
        status: "pending",
      };
      await OverrideRequestModel.create(request);
      await audit({
        actor: opts.actor,
        action: "application.override_requested",
        category: "application",
        targetType: "user",
        targetId: app.userId,
        reason: request.reason,
        meta: { applicationId: app.id, overrideRequestId: request.id, requirementKeys: request.requirementKeys },
        req: opts.req,
      });
      return { pendingOverrideId: request.id };
    }
    overrideRecord = {
      requirementKeys: unmet.map((r) => r.key),
      reason: override.reason.trim(),
      by: opts.approvedOverride?.requestedBy || opts.actor.id,
      approvedBy: opts.approvedOverride ? opts.actor.id : undefined,
      at: new Date().toISOString(),
    };
  }

  const release = await reserveCapacity(app.role, app.cityKey || cityKeyOf(userCity(user)), app.category);
  try {
    const now = new Date().toISOString();
    const updated = await transitionApplication({
      application: app,
      to: "approved",
      expectedVersion: opts.expectedVersion,
      actor: opts.actor,
      action: overrideRecord ? "application.approve_with_override" : "application.approve",
      reason: opts.reason || overrideRecord?.reason,
      set: { decidedAt: now, decidedBy: opts.actor.id, escalated: false, userFacingReason: "" },
      push: overrideRecord ? { overrides: overrideRecord } : undefined,
      accountStatus: !user.accountStatus || user.accountStatus === "restricted" ? "active" : undefined,
      req: opts.req,
    });
    if (app.status === "waitlisted") {
      await WaitlistEntryModel.updateOne(
        { userId: app.userId, status: { $in: ["waiting", "invited"] } },
        { $set: { status: "admitted", admittedAt: now, closedAt: now } },
      );
    }
    await refreshVerificationFlags(user.id);
    void notifyApplicationStatus(updated);
    return { application: updated };
  } catch (error) {
    await release();
    throw error;
  }
}
