/** User management: list, search, export, details, notes and account actions. */
import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { BookingModel, CampaignModel, CreatorModel, TransactionModel, UserModel, lean } from "../../db/models.js";
import type { User } from "../../db/types.js";
import {
  AdminNoteModel,
  AdminUserModel,
  ApplicationModel,
  AuditLogModel,
  PrivacyRequestModel,
  SupportTicketModel,
  UserActivityModel,
  UserDocumentModel,
  WaitlistEntryModel,
} from "../../admin/models.js";
import { audit } from "../../admin/audit.js";
import { maskEmail, maskPhone, pageParams, route } from "../../admin/http.js";
import { type AdminRequest, actorOf, hasPermission, requirePermission, requireStepUp, stepUpFresh } from "../../admin/session.js";
import { buildUserFilter } from "../../admin/segments.js";
import { HttpError } from "../../services/txn.js";
import { changeAccountStatus, restoreTarget } from "../../services/accountStatus.js";
import { ensureApplication, userCity } from "../../services/applications.js";
import { currentDocuments, evaluateRequirements, overriddenKeysFor, socialAccountsOf } from "../../services/verification.js";
import { publicDocument } from "../../services/documents.js";
import { capabilitiesFor } from "../../services/accessPolicy.js";
import { cityKeyOf } from "../../services/capacity.js";

export const adminUsersRouter = Router();

/** Onboarding completion: share of these checklist items done (defined, not guessed). */
export function onboardingChecklist(user: User) {
  const profile = (user.profile || {}) as Record<string, unknown>;
  const fields = (profile.fields || {}) as Record<string, string>;
  const has = (v: unknown) => typeof v === "string" && v.trim().length > 0;
  const items: { key: string; done: boolean }[] = [
    { key: "name", done: has(user.name) },
    { key: "email_verified", done: Boolean(user.emailVerified) },
    { key: "city", done: Boolean(userCity(user)) },
    { key: "photo", done: has(user.avatarUrl) || has(profile.avatarUrl) },
    user.role === "brand"
      ? { key: "company", done: has(profile.company) || has(profile.brandName) || Object.keys(fields).some((k) => /company|brand name/i.test(k) && has(fields[k])) }
      : { key: "social", done: socialAccountsOf(user).length > 0 },
    { key: "onboarding_flow", done: Boolean(user.onboardingDone) },
  ];
  const done = items.filter((i) => i.done).length;
  return { percent: Math.round((done / items.length) * 100), items };
}

function displayName(user: User) {
  const profile = (user.profile || {}) as Record<string, unknown>;
  if (user.role === "brand") return String(profile.company || profile.brandName || "");
  return String(profile.handle || "");
}

/** Assigned-scope admins (verification officers) only see users whose application is assigned to them. */
async function scopeFilter(req: AdminRequest) {
  if (req.admin!.scope !== "assigned") return {};
  const ids = (await ApplicationModel.find({ assignedReviewerId: req.admin!.id }, { userId: 1 }).lean()).map((a) => a.userId as string);
  return { id: { $in: ids } };
}

async function assertInScope(req: AdminRequest, userId: string) {
  if (req.admin!.scope !== "assigned") return;
  const assigned = await ApplicationModel.exists({ userId, assignedReviewerId: req.admin!.id });
  if (!assigned) throw new HttpError(404, "User not found");
}

async function loadUser(id: string) {
  const user = lean<User | null>(await UserModel.findOne({ id }).lean());
  if (!user) throw new HttpError(404, "User not found");
  return user;
}

const listQuery = z.object({
  segment: z.string().max(40).optional(),
  role: z.string().max(20).optional(),
  accountStatus: z.string().max(30).optional(),
  applicationStatus: z.string().max(30).optional(),
  city: z.string().max(80).optional(),
  q: z.string().max(100).optional(),
  from: z.string().max(30).optional(),
  to: z.string().max(30).optional(),
  emailVerified: z.string().max(5).optional(),
  sort: z.enum(["createdAt", "-createdAt", "name", "-name", "lastActiveAt", "-lastActiveAt"]).optional().default("-createdAt"),
  page: z.coerce.number().optional(),
  pageSize: z.coerce.number().optional(),
});

async function rowsFor(users: User[], sensitive: boolean) {
  const ids = users.map((u) => u.id);
  const [apps, docs, reviewers] = await Promise.all([
    ApplicationModel.find({ userId: { $in: ids } }, { userId: 1, assignedReviewerId: 1, id: 1, version: 1 }).lean(),
    UserDocumentModel.find({ userId: { $in: ids }, supersededBy: { $exists: false }, deletedAt: { $exists: false } }, { userId: 1, status: 1 }).lean(),
    AdminUserModel.find({}, { id: 1, name: 1 }).lean(),
  ]);
  const appBy = new Map(apps.map((a) => [a.userId as string, a]));
  const reviewerName = new Map(reviewers.map((r) => [r.id as string, r.name as string]));
  const docsBy = new Map<string, Record<string, number>>();
  for (const d of docs) {
    const m = docsBy.get(d.userId as string) || {};
    m[d.status as string] = (m[d.status as string] || 0) + 1;
    docsBy.set(d.userId as string, m);
  }
  return users.map((u) => {
    const app = appBy.get(u.id);
    const docCounts = docsBy.get(u.id) || {};
    const documentStatus = !Object.keys(docCounts).length
      ? "none"
      : docCounts.rejected || docCounts.replacement_required
        ? "action_needed"
        : docCounts.pending_review || docCounts.under_review || docCounts.uploaded
          ? "pending"
          : "verified";
    return {
      id: u.id,
      avatarUrl: u.avatarUrl || null,
      name: u.name,
      displayName: displayName(u),
      email: sensitive ? u.email : maskEmail(u.email),
      phone: sensitive ? u.phone || "" : maskPhone(u.phone),
      role: u.role,
      createdAt: u.createdAt,
      lastActiveAt: u.lastActiveAt || null,
      accountStatus: u.accountStatus || "restricted",
      applicationStatus: u.applicationStatus || "draft",
      onboardingPercent: onboardingChecklist(u).percent,
      emailVerified: Boolean(u.emailVerified),
      phoneVerified: Boolean(u.phoneVerified),
      identityVerified: Boolean(u.identityVerified),
      documentStatus,
      socialConnected: socialAccountsOf(u).length > 0,
      city: userCity(u),
      assignedReviewer: app?.assignedReviewerId ? { id: app.assignedReviewerId, name: reviewerName.get(app.assignedReviewerId as string) || "Unknown" } : null,
    };
  });
}

adminUsersRouter.get(
  "/",
  requirePermission("users.read"),
  route<AdminRequest>(async (req, res) => {
    const q = listQuery.parse(req.query);
    const { page, pageSize, skip } = pageParams(q);
    const filter = { $and: [buildUserFilter(q), await scopeFilter(req)] };
    const sortField = q.sort.replace("-", "");
    const sort: Record<string, 1 | -1> = { [sortField]: q.sort.startsWith("-") ? -1 : 1, id: 1 };
    const [total, docs] = await Promise.all([UserModel.countDocuments(filter), UserModel.find(filter).sort(sort).skip(skip).limit(pageSize).lean()]);
    const users = docs.map((d) => lean<User>(d));
    res.json({ total, page, pageSize, users: await rowsFor(users, hasPermission(req, "users.read_sensitive")), sensitive: hasPermission(req, "users.read_sensitive") });
  }),
);

function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

adminUsersRouter.get(
  "/export",
  requirePermission("users.read", "users.export"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const q = listQuery.parse(req.query);
    const filter = { $and: [buildUserFilter(q), await scopeFilter(req)] };
    const docs = (await UserModel.find(filter).sort({ createdAt: -1 }).limit(10_000).lean()).map((d) => lean<User>(d));
    const sensitive = hasPermission(req, "users.read_sensitive");
    const rows = await rowsFor(docs, sensitive);
    const header = ["id", "name", "display_name", "email", "phone", "role", "account_status", "application_status", "city", "created_at", "last_active_at", "onboarding_percent", "email_verified", "identity_verified", "social_connected", "document_status"];
    const lines = [header.join(",")].concat(
      rows.map((r) =>
        [r.id, r.name, r.displayName, r.email, r.phone, r.role, r.accountStatus, r.applicationStatus, r.city, r.createdAt, r.lastActiveAt, r.onboardingPercent, r.emailVerified, r.identityVerified, r.socialConnected, r.documentStatus].map(csvCell).join(","),
      ),
    );
    await audit({ actor: actorOf(req), action: "users.export", category: "export", meta: { filters: q, rows: rows.length, unmasked: sensitive }, req });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="orbitly-users-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(lines.join("\n"));
  }),
);

adminUsersRouter.get(
  "/:id",
  requirePermission("users.read"),
  route<AdminRequest>(async (req, res) => {
    await assertInScope(req, req.params.id);
    const user = await loadUser(req.params.id);
    const sensitive = hasPermission(req, "users.read_sensitive");
    const app = await ensureApplication(user);
    const docs = await currentDocuments(user.id);
    const [requirements, allDocs, notes, tickets, waitlist, privacy, activityDays, reviewers] = await Promise.all([
      evaluateRequirements(user, docs, await overriddenKeysFor(user.id)),
      UserDocumentModel.find({ userId: user.id, deletedAt: { $exists: false } }).sort({ type: 1, version: -1 }).lean(),
      hasPermission(req, "users.update") || hasPermission(req, "applications.review") ? AdminNoteModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(100).lean() : Promise.resolve(null),
      hasPermission(req, "support.manage") ? SupportTicketModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(20).lean() : Promise.resolve(null),
      WaitlistEntryModel.find({ userId: user.id }).sort({ enteredAt: -1 }).lean(),
      PrivacyRequestModel.find({ userId: user.id }).sort({ createdAt: -1 }).lean(),
      UserActivityModel.find({ userId: user.id }).sort({ day: -1 }).limit(30).lean(),
      AdminUserModel.find({}, { id: 1, name: 1 }).lean(),
    ]);
    const reviewerName = new Map(reviewers.map((r) => [r.id as string, r.name as string]));
    const profile = (user.profile || {}) as Record<string, unknown>;
    const fields = (profile.fields || {}) as Record<string, string>;

    // Role-specific data from the marketplace collections.
    let roleData: Record<string, unknown> = {};
    if (user.role === "creator") {
      const creator = await CreatorModel.findOne({ userId: user.id }).lean();
      const creatorId = creator ? (creator as { id: number }).id : undefined;
      const bookings = await BookingModel.find({ $or: [{ creatorUserId: user.id }, ...(creatorId !== undefined ? [{ creatorId }] : [])] }).sort({ createdAt: -1 }).limit(100).lean();
      const ledger = hasPermission(req, "payments.read") ? await TransactionModel.find({ creatorUserId: user.id }).sort({ createdAt: -1 }).limit(50).lean() : null;
      const social = socialAccountsOf(user).map((a) => {
        const acc = a as Record<string, unknown>;
        const syncedAt = (acc.syncedAt || acc.connectedAt) as string | undefined;
        const ageDays = syncedAt ? (Date.now() - new Date(syncedAt).getTime()) / 86400_000 : null;
        return {
          platform: acc.platform,
          handle: acc.handle,
          url: acc.url,
          followers: acc.followers ?? null,
          following: acc.following ?? null,
          posts: acc.posts ?? null,
          views: acc.views ?? null,
          viewRate: acc.viewRate ?? null,
          connectedAt: acc.connectedAt,
          syncedAt: syncedAt || null,
          // Instagram connects through Meta OAuth (owner logged in); YouTube is looked up by public handle.
          source: acc.platform === "instagram" && acc.accessToken ? "verified_oauth" : "public_profile_lookup",
          freshness: ageDays === null ? "unknown" : ageDays > 14 ? "stale" : "fresh",
        };
      });
      roleData = {
        creatorProfile: creator
          ? {
              id: (creator as Record<string, unknown>).id,
              name: (creator as Record<string, unknown>).name,
              handle: (creator as Record<string, unknown>).handle,
              niche: (creator as Record<string, unknown>).niche,
              category: (creator as Record<string, unknown>).category,
              tags: (creator as Record<string, unknown>).tags,
              city: (creator as Record<string, unknown>).city,
              available: (creator as Record<string, unknown>).available,
              price: (creator as Record<string, unknown>).price,
              availability: (creator as Record<string, unknown>).availability,
              locationUpdatedAt: (creator as Record<string, unknown>).locationUpdatedAt,
              // Catalog fields on the profile are self-reported/seeded unless a social account is synced.
              selfReported: { followers: (creator as Record<string, unknown>).followers, engagement: (creator as Record<string, unknown>).engagement, views: (creator as Record<string, unknown>).views },
            }
          : null,
        social,
        languages: fields["Personal Information:LANGUAGES"] || fields["Languages:LANGUAGES"] || null,
        bookings: bookings.map((b) => ({ id: b.id, brandName: b.brandName, deliverable: b.deliverable, bookingType: b.bookingType, status: b.status, date: b.date, price: b.price, createdAt: b.createdAt, closedReason: b.closedReason })),
        ledger,
        audienceInsights: null,
        audienceInsightsNote: "Audience demographics need Instagram Graph insights permissions, which this integration doesn't request.",
      };
    } else {
      const [bookings, campaigns] = await Promise.all([
        BookingModel.find({ brandUserId: user.id }).sort({ createdAt: -1 }).limit(100).lean(),
        CampaignModel.find({ ownerUserId: user.id }).sort({ _id: -1 }).limit(100).lean(),
      ]);
      const completed = bookings.filter((b) => b.status === "completed");
      roleData = {
        business: {
          company: profile.company || profile.brandName || null,
          industry: profile.industry || null,
          website: profile.website || fields["Brand Details:WEBSITE"] || null,
          gstin: sensitive ? profile.gstin || null : profile.gstin ? "•••• (hidden)" : null,
          address: sensitive ? (profile.location as Record<string, unknown> | undefined)?.label || null : null,
        },
        bookings: bookings.map((b) => ({ id: b.id, creatorName: b.creatorName, deliverable: b.deliverable, bookingType: b.bookingType, status: b.status, date: b.date, price: b.price, createdAt: b.createdAt, closedReason: b.closedReason })),
        campaigns: campaigns.map((c) => ({ id: c.id, title: c.title, status: c.status, pay: c.pay, source: c.source })),
        completedCollaborations: completed.length,
        bookedValueCompleted: completed.reduce((s, b) => s + ((b.price as number) || 0), 0),
        teamMembers: null,
        teamMembersNote: "Brand team accounts are not modelled yet.",
      };
    }

    const timeline = hasPermission(req, "audit.read")
      ? (await AuditLogModel.find({ targetId: user.id }).sort({ seq: -1 }).limit(100).lean()).map((a) => ({ id: a.id, at: a.at, actorType: a.actorType, actorId: a.actorId, action: a.action, reason: a.reason, before: a.before, after: a.after, result: a.result }))
      : null;

    res.json({
      user: {
        id: user.id,
        name: user.name,
        displayName: displayName(user),
        email: sensitive ? user.email : maskEmail(user.email),
        phone: sensitive ? user.phone || "" : maskPhone(user.phone),
        role: user.role,
        avatarUrl: user.avatarUrl || null,
        authProvider: user.authProvider || "password",
        emailVerified: Boolean(user.emailVerified),
        phoneVerified: Boolean(user.phoneVerified),
        identityVerified: Boolean(user.identityVerified),
        requirementsMet: Boolean(user.requirementsMet),
        accountStatus: user.accountStatus || "restricted",
        applicationStatus: user.applicationStatus || "draft",
        city: userCity(user),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        lastActiveAt: user.lastActiveAt || null,
        onboarding: { done: user.onboardingDone, step: user.onboardingStep, phase: user.onboardingPhase, ...onboardingChecklist(user) },
        capabilities: [...capabilitiesFor(user)],
      },
      sensitive,
      application: { ...app, assignedReviewerName: app.assignedReviewerId ? reviewerName.get(app.assignedReviewerId) || null : null },
      requirements,
      documents: allDocs.map((d) => ({ ...publicDocument(lean(d)), rev: d.rev, reviewerId: d.reviewerId, history: d.history })),
      notes: notes?.map((n) => ({ id: n.id, adminName: n.adminName, text: n.text, createdAt: n.createdAt })) ?? null,
      supportTickets: tickets?.map((t) => ({ id: t.id, subject: t.subject, status: t.status, createdAt: t.createdAt })) ?? null,
      waitlist: waitlist.map((w) => ({ id: w.id, status: w.status, reason: w.reason, reasonNote: w.reasonNote, priority: w.priority, enteredAt: w.enteredAt, closedAt: w.closedAt })),
      privacyRequests: privacy.map((p) => ({ id: p.id, type: p.type, status: p.status, createdAt: p.createdAt })),
      activityDays: activityDays.map((a) => a.day),
      timeline,
      ...roleData,
    });
  }),
);

/** Only these fields can be edited by admins (no mass assignment). */
adminUsersRouter.patch(
  "/:id",
  requirePermission("users.update"),
  route<AdminRequest>(async (req, res) => {
    await assertInScope(req, req.params.id);
    const body = z
      .object({
        name: z.string().trim().min(2).max(80).optional(),
        city: z.string().trim().min(2).max(80).optional(),
        reason: z.string().trim().min(5).max(500),
      })
      .strict()
      .parse(req.body);
    const user = await loadUser(req.params.id);
    const set: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (body.name) set.name = body.name;
    if (body.city) {
      set.city = body.city;
      set.cityKey = cityKeyOf(body.city);
    }
    await UserModel.updateOne({ id: user.id }, { $set: set });
    await audit({ actor: actorOf(req), action: "users.update", category: "user", targetType: "user", targetId: user.id, before: { name: user.name, city: user.city }, after: { name: body.name, city: body.city }, reason: body.reason, req });
    res.json({ ok: true });
  }),
);

adminUsersRouter.post(
  "/:id/notes",
  requirePermission("users.read"),
  route<AdminRequest>(async (req, res) => {
    if (!hasPermission(req, "users.update") && !hasPermission(req, "applications.review")) throw new HttpError(403, "You don't have permission to add notes.", "FORBIDDEN");
    await assertInScope(req, req.params.id);
    const body = z.object({ text: z.string().trim().min(2).max(2000) }).parse(req.body);
    await loadUser(req.params.id);
    const note = { id: `note_${nanoid(10)}`, userId: req.params.id, adminId: req.admin!.id, adminName: req.admin!.name, text: body.text, createdAt: new Date().toISOString() };
    await AdminNoteModel.create(note);
    await audit({ actor: actorOf(req), action: "users.note_added", category: "user", targetType: "user", targetId: req.params.id, meta: { noteId: note.id }, req });
    res.status(201).json({ note });
  }),
);

const accountAction = z.object({
  action: z.enum(["suspend", "block", "restore"]),
  reason: z.string().trim().min(5).max(1000),
});

async function applyAccountAction(req: AdminRequest, userId: string, action: "suspend" | "block" | "restore", reason: string) {
  const user = await loadUser(userId);
  if (action === "suspend") {
    if (!hasPermission(req, "users.suspend")) throw new HttpError(403, "Missing users.suspend", "FORBIDDEN");
    return changeAccountStatus({ user, to: "suspended", actor: actorOf(req), reason, action: "account.suspend", req });
  }
  if (action === "block") {
    if (!hasPermission(req, "users.block")) throw new HttpError(403, "Missing users.block", "FORBIDDEN");
    return changeAccountStatus({ user, to: "blocked", actor: actorOf(req), reason, action: "account.block", req });
  }
  if (!hasPermission(req, "users.restore")) throw new HttpError(403, "Missing users.restore", "FORBIDDEN");
  if (user.accountStatus === "blocked" && !hasPermission(req, "users.block")) throw new HttpError(403, "Restoring a blocked account also needs users.block", "FORBIDDEN");
  return changeAccountStatus({ user, to: restoreTarget(user), actor: actorOf(req), reason, action: "account.restore", req });
}

adminUsersRouter.post(
  "/:id/account",
  requirePermission("users.read"),
  route<AdminRequest>(async (req, res) => {
    const body = accountAction.parse(req.body);
    if (body.action === "block" && !stepUpFresh(req)) {
      throw new HttpError(403, "Confirm with your authenticator code to continue.", "STEP_UP_REQUIRED");
    }
    const result = await applyAccountAction(req, req.params.id, body.action, body.reason);
    res.json({ ok: true, ...result });
  }),
);

adminUsersRouter.post(
  "/bulk",
  requirePermission("users.read"),
  route<AdminRequest>(async (req, res) => {
    const body = z
      .object({
        ids: z.array(z.string().min(1).max(64)).min(1).max(100),
        action: z.enum(["suspend", "restore", "assign_reviewer"]),
        reason: z.string().trim().min(5).max(1000),
        reviewerId: z.string().max(64).optional(),
      })
      .parse(req.body);
    const results: { id: string; ok: boolean; error?: string }[] = [];
    for (const id of [...new Set(body.ids)]) {
      try {
        if (body.action === "assign_reviewer") {
          if (!hasPermission(req, "applications.assign")) throw new HttpError(403, "Missing applications.assign");
          const reviewer = body.reviewerId ? await AdminUserModel.findOne({ id: body.reviewerId, status: "active" }).lean() : null;
          if (!reviewer) throw new HttpError(400, "Choose an active reviewer");
          const user = await loadUser(id);
          const app = await ensureApplication(user);
          await ApplicationModel.updateOne({ id: app.id }, { $set: { assignedReviewerId: body.reviewerId, assignedAt: new Date().toISOString() }, $inc: { version: 1 } });
          await audit({ actor: actorOf(req), action: "application.assign", category: "application", targetType: "user", targetId: id, reason: body.reason, meta: { reviewerId: body.reviewerId, bulk: true }, req });
        } else {
          await applyAccountAction(req, id, body.action, body.reason);
        }
        results.push({ id, ok: true });
      } catch (error) {
        results.push({ id, ok: false, error: error instanceof Error ? error.message : "failed" });
      }
    }
    res.json({ results, succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
  }),
);
