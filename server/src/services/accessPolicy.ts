/**
 * The user access matrix. Every marketplace endpoint, the chat socket and creator search
 * ask this module, so account/application state is enforced in one place on the server.
 */
import type { NextFunction, Response } from "express";
import type { AccountStatus, ApplicationStatus, User } from "../db/types.js";
import type { AuthedRequest } from "../middleware/auth.js";

export type Capability =
  | "account.view"
  | "profile.update"
  | "documents.upload"
  | "support.contact"
  | "privacy.request"
  | "waitlist.view"
  | "invitation.accept"
  | "application.resubmit"
  | "application.reapply"
  | "application.withdraw"
  | "account.reactivate"
  | "account.cancel_deletion"
  // Marketplace
  | "marketplace.search"
  | "bookings.create"
  | "bookings.respond"
  | "bookings.view"
  | "bookings.progress"
  | "bookings.complete"
  | "campaigns.publish"
  | "campaigns.apply"
  | "messages.initiate"
  | "messages.send"
  | "creator.discoverable"
  | "availability.manage"
  | "location.share"
  | "payouts.withdraw";

/** States as stored; accounts created before the admin system have none → deny by default. */
export function accountStatusOf(user: Pick<User, "accountStatus">): AccountStatus {
  return user.accountStatus || "restricted";
}

export function applicationStatusOf(user: Pick<User, "applicationStatus">): ApplicationStatus {
  return user.applicationStatus || "draft";
}

/** Signed-in requests are refused outright for these (tokens are also revoked on block). */
export function isLockedOut(user: Pick<User, "accountStatus">) {
  const status = accountStatusOf(user);
  return status === "blocked" || status === "deleted";
}

const ONBOARDING: Capability[] = ["account.view", "profile.update", "documents.upload", "support.contact", "privacy.request"];

export function capabilitiesFor(
  user: Pick<User, "role" | "accountStatus" | "applicationStatus" | "requirementsMet">,
): Set<Capability> {
  const account = accountStatusOf(user);
  const application = applicationStatusOf(user);
  const caps = new Set<Capability>();
  const add = (...list: Capability[]) => list.forEach((c) => caps.add(c));

  switch (account) {
    case "blocked":
    case "deleted":
      return caps;
    case "deactivated":
      add("account.view", "account.reactivate", "privacy.request", "support.contact");
      return caps;
    case "deletion_pending":
      add("account.view", "account.cancel_deletion", "privacy.request", "support.contact");
      return caps;
    case "suspended":
      // No new marketplace activity; existing obligations, support and appeals remain.
      add("account.view", "support.contact", "privacy.request", "bookings.view", "bookings.complete", "messages.send");
      if (user.role === "creator") add("payouts.withdraw");
      return caps;
    case "restricted":
    case "active":
      break;
  }

  if (account === "active" && application === "approved") {
    add(...ONBOARDING, "bookings.view", "bookings.progress", "bookings.complete", "messages.initiate", "messages.send");
    if (user.role === "brand") add("marketplace.search", "bookings.create", "campaigns.publish");
    if (user.role === "creator") {
      add("bookings.respond", "campaigns.apply", "availability.manage", "location.share", "payouts.withdraw");
      // An expired/revoked mandatory document hides the creator until it is replaced.
      if (user.requirementsMet !== false) add("creator.discoverable");
    }
    return caps;
  }

  // Not approved (or approved but still restricted): onboarding-only access.
  switch (application) {
    case "draft":
    case "submitted":
    case "pending_review":
    case "under_review":
      add(...ONBOARDING, "application.withdraw");
      break;
    case "info_required":
      add(...ONBOARDING, "application.resubmit", "application.withdraw");
      break;
    case "waitlisted":
      add(...ONBOARDING, "waitlist.view", "invitation.accept", "application.withdraw");
      break;
    case "rejected":
      add("account.view", "support.contact", "privacy.request", "application.reapply");
      break;
    case "withdrawn":
      add("account.view", "support.contact", "privacy.request", "application.reapply");
      break;
    case "approved":
      // Approved but account not active (should not persist): onboarding only.
      add(...ONBOARDING);
      break;
  }
  return caps;
}

export function can(user: Parameters<typeof capabilitiesFor>[0], capability: Capability) {
  return capabilitiesFor(user).has(capability);
}

/** Message for a refused capability, so the app can explain what's going on. */
export function restrictionMessage(user: Parameters<typeof capabilitiesFor>[0]) {
  const account = accountStatusOf(user);
  const application = applicationStatusOf(user);
  if (account === "suspended") return "Your account is suspended. Contact support for details.";
  if (account === "deactivated") return "Your account is deactivated. Reactivate it to continue.";
  if (account === "deletion_pending") return "Your account is scheduled for deletion.";
  if (account === "blocked" || account === "deleted") return "This account can no longer be used.";
  switch (application) {
    case "waitlisted":
      return "You're on the waitlist. Marketplace features open once you're admitted.";
    case "rejected":
      return "Your application was not approved.";
    case "info_required":
      return "We need more information before your application can be approved.";
    case "approved":
      return "Your account is not active yet.";
    default:
      return "Your application is being reviewed. Marketplace features open once you're approved.";
  }
}

/** Express guard: 403 with code ACCOUNT_RESTRICTED when the signed-in user lacks a capability. */
export function requireCapability(capability: Capability) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    if (can(user, capability)) return next();
    return res.status(403).json({
      error: restrictionMessage(user),
      code: "ACCOUNT_RESTRICTED",
      capability,
      accountStatus: accountStatusOf(user),
      applicationStatus: applicationStatusOf(user),
    });
  };
}

/** Whether a creator (by their account) may appear in search and receive new requests. */
export function isCreatorEligible(user: Pick<User, "role" | "accountStatus" | "applicationStatus" | "requirementsMet"> | null | undefined) {
  if (!user || user.role !== "creator") return false;
  return can(user, "creator.discoverable");
}

/** Whether a brand may send new requests/publish (used when the creator accepts, too). */
export function isBrandEligible(user: Pick<User, "role" | "accountStatus" | "applicationStatus" | "requirementsMet"> | null | undefined) {
  if (!user || user.role !== "brand") return false;
  return can(user, "bookings.create");
}
