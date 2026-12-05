/**
 * User segments. The dashboard counts and the user list both build their Mongo filter
 * from these definitions, so a dashboard number always equals the filtered list total.
 */
import { escapeRegex } from "./http.js";

const IST_OFFSET_MS = 5.5 * 3600_000;

/** Start of today / this week (Monday) / this month in India Standard Time, as ISO strings. */
export function periodStarts(now = new Date()) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const dayStart = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_OFFSET_MS;
  const weekday = (ist.getUTCDay() + 6) % 7; // Monday = 0
  const weekStart = dayStart - weekday * 86400_000;
  const monthStart = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_OFFSET_MS;
  return {
    today: new Date(dayStart).toISOString(),
    week: new Date(weekStart).toISOString(),
    month: new Date(monthStart).toISOString(),
    last7: new Date(now.getTime() - 7 * 86400_000).toISOString(),
    last30: new Date(now.getTime() - 30 * 86400_000).toISOString(),
  };
}

type Filter = Record<string, unknown>;

const socialConnected: Filter = {
  $expr: { $gt: [{ $size: { $objectToArray: { $ifNull: ["$profile.social", {}] } } }, 0] },
};

export function segmentDefinitions(now = new Date()): Record<string, { label: string; definition: string; filter: Filter }> {
  const p = periodStarts(now);
  return {
    all: { label: "All registered users", definition: "Every user account, including restricted and deleted ones.", filter: {} },
    brands: { label: "Brands", definition: "Accounts with role brand.", filter: { role: "brand" } },
    creators: { label: "Creators", definition: "Accounts with role creator.", filter: { role: "creator" } },
    registered_today: { label: "New today", definition: "Created since 00:00 IST today.", filter: { createdAt: { $gte: p.today } } },
    registered_week: { label: "New this week", definition: "Created since Monday 00:00 IST.", filter: { createdAt: { $gte: p.week } } },
    registered_month: { label: "New this month", definition: "Created since the 1st of this month, 00:00 IST.", filter: { createdAt: { $gte: p.month } } },
    approved: { label: "Approved", definition: "Application status approved (any account status).", filter: { applicationStatus: "approved" } },
    not_submitted: { label: "Not submitted", definition: "Application in draft, or accounts from before the review system that haven't been migrated.", filter: { applicationStatus: { $in: [null, "draft"] } } },
    pending: { label: "Pending approval", definition: "Submitted and waiting in the review queue.", filter: { applicationStatus: { $in: ["submitted", "pending_review"] } } },
    under_review: { label: "Undergoing verification", definition: "A reviewer has started the review.", filter: { applicationStatus: "under_review" } },
    info_required: { label: "Additional info required", definition: "Reviewer asked the user for more information.", filter: { applicationStatus: "info_required" } },
    waitlisted: { label: "Waitlisted", definition: "Application status waitlisted.", filter: { applicationStatus: "waitlisted" } },
    rejected: { label: "Rejected", definition: "Application status rejected.", filter: { applicationStatus: "rejected" } },
    withdrawn: { label: "Withdrawn", definition: "User withdrew the application.", filter: { applicationStatus: "withdrawn" } },
    suspended: { label: "Suspended", definition: "Account status suspended.", filter: { accountStatus: "suspended" } },
    blocked: { label: "Blocked", definition: "Account status blocked.", filter: { accountStatus: "blocked" } },
    deactivated: { label: "Deactivated / deletion", definition: "Account deactivated, deletion pending, or deleted.", filter: { accountStatus: { $in: ["deactivated", "deletion_pending", "deleted"] } } },
    active_accounts: { label: "Active accounts", definition: "Account status active.", filter: { accountStatus: "active" } },
    active_today: { label: "Active today", definition: "Made an authenticated request since 00:00 IST today (tracked since the activity feature shipped).", filter: { lastActiveAt: { $gte: p.today } } },
    active_7d: { label: "Active (7 days)", definition: "Made an authenticated request in the last 7×24 hours.", filter: { lastActiveAt: { $gte: p.last7 } } },
    active_30d: { label: "Active (30 days)", definition: "Made an authenticated request in the last 30×24 hours.", filter: { lastActiveAt: { $gte: p.last30 } } },
    onboarding_complete: { label: "Completed onboarding", definition: "Finished the in-app onboarding flow.", filter: { onboardingDone: true } },
    onboarding_incomplete: { label: "Incomplete onboarding", definition: "Has not finished the in-app onboarding flow.", filter: { onboardingDone: { $ne: true } } },
    email_verified: { label: "Email verified", definition: "Email confirmed by code or Google.", filter: { emailVerified: true } },
    phone_verified: { label: "Phone verified", definition: "Phone confirmed (no phone verification flow exists yet, so this is 0 until one is added).", filter: { phoneVerified: true } },
    identity_verified: { label: "Identity verified", definition: "Identity document verified by a reviewer and not expired.", filter: { identityVerified: true } },
    social_connected: { label: "Social connected", definition: "At least one Instagram or YouTube account connected.", filter: socialConnected },
  };
}

export type UserListParams = {
  segment?: string;
  role?: string;
  accountStatus?: string;
  applicationStatus?: string;
  city?: string;
  q?: string;
  from?: string;
  to?: string;
  emailVerified?: string;
};

/** Combines the segment with list/dashboard filters. Unknown values are ignored, never interpolated. */
export function buildUserFilter(params: UserListParams, now = new Date()): Filter {
  const parts: Filter[] = [];
  const defs = segmentDefinitions(now);
  if (params.segment && defs[params.segment]) parts.push(defs[params.segment].filter);
  if (params.role === "brand" || params.role === "creator") parts.push({ role: params.role });
  const accountStatuses = ["restricted", "active", "suspended", "blocked", "deactivated", "deletion_pending", "deleted"];
  if (params.accountStatus && accountStatuses.includes(params.accountStatus)) {
    parts.push(params.accountStatus === "restricted" ? { accountStatus: { $in: [null, "restricted"] } } : { accountStatus: params.accountStatus });
  }
  const appStatuses = ["draft", "submitted", "pending_review", "under_review", "info_required", "waitlisted", "approved", "rejected", "withdrawn"];
  if (params.applicationStatus && appStatuses.includes(params.applicationStatus)) {
    parts.push(params.applicationStatus === "draft" ? { applicationStatus: { $in: [null, "draft"] } } : { applicationStatus: params.applicationStatus });
  }
  if (params.city) parts.push({ cityKey: params.city.trim().toLowerCase() });
  if (params.emailVerified === "true") parts.push({ emailVerified: true });
  if (params.emailVerified === "false") parts.push({ emailVerified: { $ne: true } });
  const range: Filter = {};
  if (params.from && /^\d{4}-\d{2}-\d{2}/.test(params.from)) range.$gte = new Date(params.from).toISOString();
  if (params.to && /^\d{4}-\d{2}-\d{2}/.test(params.to)) range.$lte = new Date(`${params.to.slice(0, 10)}T23:59:59.999+05:30`).toISOString();
  if (Object.keys(range).length) parts.push({ createdAt: range });
  const q = (params.q || "").trim().slice(0, 100);
  if (q) {
    const rx = { $regex: escapeRegex(q), $options: "i" };
    parts.push({ $or: [{ id: q }, { name: rx }, { email: rx }, { "profile.company": rx }, { "profile.brandName": rx }, { "profile.handle": rx }] });
  }
  return parts.length ? { $and: parts } : {};
}
