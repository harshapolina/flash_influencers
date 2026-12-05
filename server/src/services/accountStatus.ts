/**
 * Account access transitions (separate from application review).
 *
 * Booking policy when an account is suspended, blocked or deactivated:
 *  - pending requests involving the account are declined (closedReason recorded) and the
 *    other party is notified, so nobody waits on a request that can't be accepted;
 *  - accepted bookings that haven't started stay on record but can't be started
 *    (start needs the bookings.progress capability) and the other party is told;
 *  - in-progress bookings can still be completed, so obligations and payouts aren't lost;
 *  - nothing is deleted: bookings, messages and transactions are kept.
 */
import type { Request } from "express";
import { BookingModel, CreatorModel, UserModel, lean } from "../db/models.js";
import type { AccountStatus, Booking, User } from "../db/types.js";
import { audit, type AuditActor } from "../admin/audit.js";
import { HttpError, withTransaction } from "./txn.js";
import { notifyAccount, notifyUser } from "./notify.js";
import { closeUserConnections, sendToUser } from "../ws/chatHub.js";
import { UserDocumentModel } from "../admin/models.js";

const ACCOUNT_TRANSITIONS: Record<AccountStatus, AccountStatus[]> = {
  restricted: ["blocked", "suspended", "deactivated", "deletion_pending"],
  active: ["suspended", "blocked", "deactivated", "deletion_pending"],
  suspended: ["active", "restricted", "blocked", "deletion_pending"],
  blocked: ["active", "restricted", "deletion_pending"],
  deactivated: ["active", "restricted", "deletion_pending"],
  deletion_pending: ["active", "restricted", "deleted"],
  deleted: [],
};

/** Where "restore" leads: active only if the application is approved. */
export function restoreTarget(user: Pick<User, "applicationStatus">): AccountStatus {
  return user.applicationStatus === "approved" ? "active" : "restricted";
}

async function closeOpenBookings(user: User, why: string) {
  const creator = user.role === "creator" ? await CreatorModel.findOne({ userId: user.id }).lean() : null;
  const partyFilter =
    user.role === "brand"
      ? { brandUserId: user.id }
      : { $or: [{ creatorUserId: user.id }, ...(creator ? [{ creatorId: (creator as { id: number }).id }] : [])] };
  const pending = (await BookingModel.find({ ...partyFilter, status: "pending" }).lean()).map((b) => lean<Booking>(b));
  for (const booking of pending) {
    const res = await BookingModel.updateOne({ id: booking.id, status: "pending" }, { $set: { status: "declined", closedReason: why } });
    if (res.modifiedCount !== 1) continue;
    const other = user.role === "brand" ? booking.creatorUserId : booking.brandUserId;
    void notifyUser(other, {
      kind: "booking_declined",
      title: "Booking request closed",
      body: `The request for ${booking.deliverable} was closed because the other account is no longer available.`,
      bookingId: booking.id,
      dedupeKey: `booking-closed:${booking.id}`,
    });
  }
  const held = (await BookingModel.find({ ...partyFilter, status: "accepted" }).lean()).map((b) => lean<Booking>(b));
  for (const booking of held) {
    const other = user.role === "brand" ? booking.creatorUserId : booking.brandUserId;
    void notifyUser(other, {
      kind: "booking_declined",
      title: "Booking on hold",
      body: `${booking.deliverable} on ${booking.date} is on hold: the other account is currently restricted. Contact support if you need help.`,
      bookingId: booking.id,
      dedupeKey: `booking-hold:${booking.id}:${user.id}`,
    });
  }
  return { declined: pending.length, onHold: held.length };
}

const COPY: Partial<Record<AccountStatus, { title: string; body: string }>> = {
  suspended: { title: "Your account is suspended", body: "New marketplace activity is paused on your account. You can still see existing bookings and contact support." },
  active: { title: "Your account access is restored", body: "Your Orbitly account is active again." },
  restricted: { title: "Your account access is restored", body: "You can sign in again and continue your application." },
  deactivated: { title: "Account deactivated", body: "Your account is deactivated. Sign in to reactivate it." },
  deletion_pending: { title: "Account deletion requested", body: "We've received your deletion request. Your account will be deleted after review; sign in to cancel." },
};

export async function changeAccountStatus(opts: {
  user: User;
  to: AccountStatus;
  actor: AuditActor;
  reason: string;
  action: string;
  req?: Request;
}) {
  const from = (opts.user.accountStatus || "restricted") as AccountStatus;
  const { to } = opts;
  if (!ACCOUNT_TRANSITIONS[from].includes(to)) {
    throw new HttpError(422, `An account can't go from ${from} to ${to}.`, "INVALID_TRANSITION");
  }
  if (to === "active" && opts.user.applicationStatus !== "approved") {
    throw new HttpError(422, "Only approved accounts can be made active.", "NOT_APPROVED");
  }
  if (!opts.reason || opts.reason.trim().length < 5) throw new HttpError(400, "A reason (5+ characters) is required.");

  const now = new Date().toISOString();
  const revokeSessions = to === "blocked" || to === "deleted";
  await withTransaction(async (session) => {
    const res = await UserModel.updateOne(
      { id: opts.user.id, ...(opts.user.accountStatus ? { accountStatus: from } : { accountStatus: { $in: [null, "restricted"] } }) },
      { $set: { accountStatus: to, updatedAt: now }, ...(revokeSessions ? { $inc: { tokenVersion: 1 } } : {}) },
      { session },
    );
    if (res.modifiedCount !== 1) throw new HttpError(409, "This account just changed. Reload and try again.", "CONCURRENT_UPDATE");
  });

  let bookings: { declined: number; onHold: number } | undefined;
  if (["suspended", "blocked", "deactivated", "deletion_pending", "deleted"].includes(to)) {
    if (opts.user.role === "creator") await CreatorModel.updateOne({ userId: opts.user.id }, { $set: { available: false } });
    bookings = await closeOpenBookings(opts.user, `account ${to}`);
  }
  if (revokeSessions) closeUserConnections(opts.user.id);
  else sendToUser(opts.user.id, { type: "account", accountStatus: to });

  await audit({
    actor: opts.actor,
    action: opts.action,
    category: "account",
    targetType: "user",
    targetId: opts.user.id,
    before: { accountStatus: from },
    after: { accountStatus: to, sessionsRevoked: revokeSessions },
    reason: opts.reason,
    meta: bookings,
    req: opts.req,
  });
  const copy = COPY[to];
  if (copy) void notifyAccount(opts.user, copy.title, copy.body, `acct:${opts.user.id}:${to}:${now}`);
  return { from, to, bookings };
}

/** Anonymises a user after an approved deletion request; keeps booking/financial records. */
export async function anonymiseUser(user: User, actor: AuditActor, reason: string, req?: Request) {
  await changeAccountStatus({ user, to: "deleted", actor, reason, action: "privacy.delete_account", req });
  const placeholder = `deleted+${user.id}@deleted.invalid`;
  await UserModel.updateOne(
    { id: user.id },
    {
      $set: { name: "Deleted user", email: placeholder, passwordHash: "", profile: {}, phone: "", city: "", cityKey: "" },
      $unset: { googleId: 1, avatarUrl: 1 },
    },
  );
  await CreatorModel.updateOne({ userId: user.id }, { $set: { name: "Deleted creator", handle: "", image: "", available: false }, $unset: { lat: 1, lon: 1 } });
  // Documents leave storage at the next retention sweep (immediately due).
  await UserDocumentModel.updateMany({ userId: user.id, deletedAt: { $exists: false } }, { $set: { retentionUntil: new Date().toISOString() } });
}
