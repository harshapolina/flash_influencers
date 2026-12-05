/** Waitlist entries, invitations and admission. Application status changes go through the workflow. */
import { nanoid } from "nanoid";
import type { Request } from "express";
import { UserModel, lean } from "../db/models.js";
import type { User } from "../db/types.js";
import { WaitlistEntryModel, WaitlistInvitationModel } from "../admin/models.js";
import { audit, type AuditActor } from "../admin/audit.js";
import { hashToken, randomToken } from "../admin/crypto.js";
import { config } from "../config.js";
import { HttpError } from "./txn.js";
import { cityKeyOf, getPolicy } from "./capacity.js";
import { ensureApplication, notifyApplicationStatus, transitionApplication, userCategory, userCity } from "./applications.js";
import { notifyAccount } from "./notify.js";

export const WAITLIST_REASONS = {
  capacity: "Platform capacity reached",
  city_not_launched: "City not launched yet",
  supply_exceeds_demand: "Creator supply exceeds demand",
  brand_onboarding_paused: "Brand onboarding temporarily restricted",
  manual_review: "Additional manual review required",
  phased_onboarding: "Phased onboarding",
  other: "Other (documented)",
} as const;
export type WaitlistReason = keyof typeof WAITLIST_REASONS;

export type WaitlistEntry = {
  id: string;
  userId: string;
  role: "brand" | "creator";
  cityKey?: string;
  city?: string;
  category?: string;
  reason: WaitlistReason;
  reasonNote?: string;
  priority: number;
  priorityCategory: string;
  status: "waiting" | "invited" | "admitted" | "removed" | "returned" | "rejected";
  assignedReviewerId?: string;
  enteredAt: string;
  admittedAt?: string;
  closedAt?: string;
  history: { from: string; to: string; by?: string; byType: string; at: string; reason?: string }[];
};

export async function openEntry(userId: string) {
  return lean<WaitlistEntry | null>(await WaitlistEntryModel.findOne({ userId, status: { $in: ["waiting", "invited"] } }).lean());
}

/** Queue position among waiting entries of the same role and city (priority, then entry time). */
export async function queuePosition(entry: WaitlistEntry) {
  if (entry.status !== "waiting") return null;
  const base = { role: entry.role, cityKey: entry.cityKey || "", status: "waiting" };
  const ahead = await WaitlistEntryModel.countDocuments({
    ...base,
    $or: [{ priority: { $gt: entry.priority } }, { priority: entry.priority, enteredAt: { $lt: entry.enteredAt } }],
  });
  const total = await WaitlistEntryModel.countDocuments(base);
  return { position: ahead + 1, total };
}

export async function addToWaitlist(opts: {
  user: User;
  reason: WaitlistReason;
  note?: string;
  priority?: number;
  expectedVersion: number;
  actor: AuditActor;
  req?: Request;
}) {
  if (!(opts.reason in WAITLIST_REASONS)) throw new HttpError(400, "Unknown waitlist reason");
  if (opts.reason === "other" && (!opts.note || opts.note.trim().length < 10)) {
    throw new HttpError(400, "Document the reason (10+ characters) when choosing Other.");
  }
  const app = await ensureApplication(opts.user);
  const reasonText = `${WAITLIST_REASONS[opts.reason]}${opts.note ? ` — ${opts.note.trim()}` : ""}`;
  const updated = await transitionApplication({
    application: app,
    to: "waitlisted",
    expectedVersion: opts.expectedVersion,
    actor: opts.actor,
    action: "application.waitlist",
    reason: reasonText,
    set: { userFacingReason: WAITLIST_REASONS[opts.reason] },
    req: opts.req,
  });
  const now = new Date().toISOString();
  const city = userCity(opts.user);
  const entry: WaitlistEntry = {
    id: `wl_${nanoid(12)}`,
    userId: opts.user.id,
    role: opts.user.role,
    city,
    cityKey: cityKeyOf(city),
    category: userCategory(opts.user),
    reason: opts.reason,
    reasonNote: opts.note?.trim(),
    priority: Math.max(0, Math.min(100, opts.priority ?? 50)),
    priorityCategory: "standard",
    status: "waiting",
    enteredAt: now,
    history: [{ from: "none", to: "waiting", by: opts.actor.id, byType: opts.actor.type, at: now, reason: reasonText }],
  };
  try {
    await WaitlistEntryModel.create(entry);
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
  void notifyApplicationStatus(updated, WAITLIST_REASONS[opts.reason]);
  return { application: updated, entry: await openEntry(opts.user.id) };
}

async function setEntryStatus(entry: WaitlistEntry, to: WaitlistEntry["status"], actor: AuditActor, reason?: string, extra: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  const closing = ["admitted", "removed", "returned", "rejected"].includes(to);
  const updated = await WaitlistEntryModel.findOneAndUpdate(
    { id: entry.id, status: entry.status },
    {
      $set: { status: to, ...(closing ? { closedAt: now } : {}), ...extra },
      $push: { history: { from: entry.status, to, by: actor.id, byType: actor.type, at: now, reason } },
    },
    { new: true },
  ).lean();
  if (!updated) throw new HttpError(409, "This waitlist entry just changed. Reload and try again.", "CONCURRENT_UPDATE");
  return lean<WaitlistEntry>(updated);
}

export async function sendInvitation(opts: { entry: WaitlistEntry; actor: AuditActor; resend?: boolean; req?: Request }) {
  const policy = await getPolicy();
  const user = lean<User | null>(await UserModel.findOne({ id: opts.entry.userId }).lean());
  if (!user) throw new HttpError(404, "User not found");
  if (user.accountStatus === "blocked" || user.accountStatus === "suspended" || user.accountStatus === "deleted") {
    throw new HttpError(422, "This account can't be invited in its current state.");
  }
  const existing = lean<{ id: string; resendCount: number } | null>(
    await WaitlistInvitationModel.findOne({ entryId: opts.entry.id, status: "sent" }).lean(),
  );
  if (opts.resend) {
    if (!existing) throw new HttpError(422, "There is no open invitation to resend.");
    if (existing.resendCount >= policy.maxResends) throw new HttpError(429, `Invitations can be resent at most ${policy.maxResends} times.`);
    await WaitlistInvitationModel.updateOne({ id: existing.id }, { $set: { status: "revoked" } });
  } else if (opts.entry.status !== "waiting") {
    throw new HttpError(422, "Only waiting entries can be invited.");
  }
  const token = randomToken(24);
  const now = new Date();
  const invitation = {
    id: `inv_${nanoid(12)}`,
    entryId: opts.entry.id,
    userId: opts.entry.userId,
    tokenHash: hashToken(token),
    status: "sent",
    sentAt: now.toISOString(),
    sentBy: opts.actor.id,
    expiresAt: new Date(now.getTime() + policy.invitationTtlHours * 3600_000).toISOString(),
    resendCount: opts.resend && existing ? existing.resendCount + 1 : 0,
  };
  await WaitlistInvitationModel.create(invitation);
  if (opts.entry.status === "waiting") await setEntryStatus(opts.entry, "invited", opts.actor, "Invitation sent");
  await audit({
    actor: opts.actor,
    action: opts.resend ? "waitlist.invitation_resend" : "waitlist.invite",
    category: "waitlist",
    targetType: "user",
    targetId: opts.entry.userId,
    meta: { entryId: opts.entry.id, invitationId: invitation.id, expiresAt: invitation.expiresAt },
    req: opts.req,
  });
  const link = `${config.userAppUrl}?invite=${encodeURIComponent(token)}`;
  void notifyAccount(
    user,
    "You're invited to continue",
    `There's room for you now. Open Orbitly and accept your invitation before ${invitation.expiresAt.slice(0, 10)} to continue to final review. Link: ${link}`,
    `invite:${invitation.id}`,
  );
  return { invitationId: invitation.id, expiresAt: invitation.expiresAt };
}

/** User accepts their open invitation → back to review (eligibility is checked again by an admin). */
export async function acceptInvitation(user: User, token: string | undefined, req?: Request) {
  const entry = await openEntry(user.id);
  if (!entry || entry.status !== "invited") throw new HttpError(404, "You don't have an open invitation.");
  const invitation = lean<{ id: string; tokenHash: string; expiresAt: string } | null>(
    await WaitlistInvitationModel.findOne({ entryId: entry.id, status: "sent" }).lean(),
  );
  if (!invitation) throw new HttpError(404, "You don't have an open invitation.");
  if (token && hashToken(token) !== invitation.tokenHash) throw new HttpError(403, "This invitation link isn't valid for your account.");
  if (new Date(invitation.expiresAt).getTime() < Date.now()) {
    await WaitlistInvitationModel.updateOne({ id: invitation.id }, { $set: { status: "expired" } });
    await setEntryStatus(entry, "waiting", { type: "system" }, "Invitation expired");
    throw new HttpError(410, "This invitation has expired. We'll send a new one when there's room.");
  }
  const marked = await WaitlistInvitationModel.updateOne({ id: invitation.id, status: "sent" }, { $set: { status: "accepted", acceptedAt: new Date().toISOString() } });
  if (marked.modifiedCount !== 1) throw new HttpError(409, "This invitation was already used.");
  const actor: AuditActor = { type: "user", id: user.id, roles: [user.role] };
  await setEntryStatus(entry, "returned", actor, "Invitation accepted");
  const app = await ensureApplication(user);
  const updated = await transitionApplication({ application: app, to: "pending_review", actor, action: "waitlist.invitation_accept", reason: "Accepted waitlist invitation", set: { userFacingReason: "" }, req });
  void notifyApplicationStatus(updated);
  return updated;
}

export async function returnToReview(opts: { entry: WaitlistEntry; actor: AuditActor; reason: string; req?: Request }) {
  const user = lean<User | null>(await UserModel.findOne({ id: opts.entry.userId }).lean());
  if (!user) throw new HttpError(404, "User not found");
  const app = await ensureApplication(user);
  const updated = await transitionApplication({ application: app, to: "pending_review", actor: opts.actor, action: "waitlist.return_to_review", reason: opts.reason, set: { userFacingReason: "" }, req: opts.req });
  await setEntryStatus(opts.entry, "returned", opts.actor, opts.reason);
  await WaitlistInvitationModel.updateMany({ entryId: opts.entry.id, status: "sent" }, { $set: { status: "revoked" } });
  void notifyApplicationStatus(updated);
  return updated;
}

/** Background job: expire unanswered invitations and put their entries back in the queue. */
export async function expireInvitations() {
  const now = new Date().toISOString();
  const stale = await WaitlistInvitationModel.find({ status: "sent", expiresAt: { $lte: now } }).lean();
  for (const inv of stale) {
    await WaitlistInvitationModel.updateOne({ id: inv.id, status: "sent" }, { $set: { status: "expired" } });
    const entry = lean<WaitlistEntry | null>(await WaitlistEntryModel.findOne({ id: inv.entryId, status: "invited" }).lean());
    if (entry) await setEntryStatus(entry, "waiting", { type: "system", id: "invitation-expiry" }, "Invitation expired");
  }
  return stale.length;
}

export { setEntryStatus };
