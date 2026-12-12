/** What a signed-in brand/creator sees about their own application, documents, waitlist, support and privacy. */
import express, { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { BookingModel, CampaignModel, CreatorModel, MessageModel, TransactionModel, UserModel, lean } from "../db/models.js";
import type { User } from "../db/types.js";
import { ConsentRecordModel, PrivacyRequestModel, SupportTicketModel, UserDocumentModel, WaitlistInvitationModel } from "../admin/models.js";
import { audit } from "../admin/audit.js";
import { route } from "../admin/http.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { rateLimit } from "../middleware/security.js";
import { accountStatusOf, applicationStatusOf, can, capabilitiesFor, restrictionMessage } from "../services/accessPolicy.js";
import { ensureApplication, notifyApplicationStatus, transitionApplication } from "../services/applications.js";
import { changeAccountStatus } from "../services/accountStatus.js";
import { publicDocument, uploadDocument } from "../services/documents.js";
import { MAX_COVERS, deleteStoredImage, saveAvatar } from "../services/avatars.js";
import { HttpError } from "../services/txn.js";
import { DOCUMENT_TYPES, evaluateRequirements, isDocumentType, overriddenKeysFor, requirementsMetFor, type DocumentRecord } from "../services/verification.js";
import { acceptInvitation, openEntry, queuePosition, WAITLIST_REASONS } from "../services/waitlist.js";
import { publicUser } from "../utils/http.js";

export const accountRouter = Router();
accountRouter.use(requireAuth);

function need(user: User, capability: Parameters<typeof can>[1]) {
  if (!can(user, capability)) throw new HttpError(403, restrictionMessage(user), "ACCOUNT_RESTRICTED");
}

accountRouter.get(
  "/status",
  route<AuthedRequest>(async (req, res) => {
    let user = req.user!;
    const app = await ensureApplication(user);
    const docs = (await UserDocumentModel.find({ userId: user.id, deletedAt: { $exists: false }, supersededBy: { $exists: false } }).sort({ type: 1 }).lean()).map((d) => lean<DocumentRecord>(d));
    const requirements = await evaluateRequirements(user, new Map(docs.map((d) => [d.type, d])), await overriddenKeysFor(user.id));
    // Self-heal the stored flag when the rules changed since it was last derived (it gates search).
    const met = requirementsMetFor(requirements, user.grandfathered);
    if (met !== Boolean(user.requirementsMet)) {
      await UserModel.updateOne({ id: user.id }, { $set: { requirementsMet: met } });
      user = { ...user, requirementsMet: met };
    }
    const entry = await openEntry(user.id);
    const invitation = entry?.status === "invited" ? await WaitlistInvitationModel.findOne({ entryId: entry.id, status: "sent" }, { expiresAt: 1, sentAt: 1 }).lean() : null;
    const openInfo = app.infoRequests.filter((r) => !r.resolvedAt);
    const reapplyAt = app.reapplyAfter ? new Date(app.reapplyAfter).getTime() : 0;
    res.json({
      accountStatus: accountStatusOf(user),
      applicationStatus: applicationStatusOf(user),
      capabilities: [...capabilitiesFor(user)],
      message: can(user, "bookings.view") && accountStatusOf(user) === "active" ? null : restrictionMessage(user),
      application: {
        status: app.status,
        submittedAt: app.submittedAt,
        decidedAt: app.decidedAt,
        // Only the message written for the user; internal notes and reviewer identity stay private.
        reason: app.userFacingReason || null,
        infoRequests: openInfo.map((r) => ({ id: r.id, message: r.message, items: r.items, requestedAt: r.requestedAt })),
        canReapply: app.status === "withdrawn" || (app.status === "rejected" && Boolean(app.allowReapply) && reapplyAt <= Date.now()),
        reapplyAfter: app.status === "rejected" && app.allowReapply ? app.reapplyAfter : null,
      },
      requirements: requirements.map((r) => ({ key: r.key, label: r.label, description: r.description, kind: r.kind, documentType: r.documentType, mandatory: r.mandatory, satisfied: r.satisfied, state: r.state, detail: r.kind === "document" ? r.detail : undefined })),
      documents: docs.map(publicDocument),
      documentTypes: DOCUMENT_TYPES,
      waitlist: entry
        ? {
            status: entry.status,
            reason: WAITLIST_REASONS[entry.reason] || null,
            enteredAt: entry.enteredAt,
            queue: await queuePosition(entry),
            invitation: invitation ? { expiresAt: invitation.expiresAt, sentAt: invitation.sentAt } : null,
          }
        : null,
    });
  }),
);

const uploadLimiter = rateLimit({ name: "doc-upload", windowMs: 60 * 60_000, max: 30, key: (req) => (req as AuthedRequest).user?.id || req.ip || "" });

/** Raw file body (Content-Type image/* or application/pdf); the real type is sniffed from the bytes. */
accountRouter.post(
  "/documents",
  uploadLimiter,
  express.raw({ type: () => true, limit: "9mb" }),
  route<AuthedRequest>(async (req, res) => {
    need(req.user!, "documents.upload");
    const type = String(req.query.type || "");
    if (!isDocumentType(type)) throw new HttpError(400, "Unknown document type");
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, "Send the file as the request body.");
    const doc = await uploadDocument(req.user!, type, req.body, req);
    res.status(201).json({ document: doc });
  }),
);

/** Public profile photo (what brands see on the creator card). Raw image body. Also filed as the
 * profile_photo verification document so the requirement goes to review; that part is best effort. */
accountRouter.post(
  "/avatar",
  uploadLimiter,
  express.raw({ type: () => true, limit: "9mb" }),
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    need(user, "profile.update");
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, "Send the photo as the request body.");
    const avatarUrl = await saveAvatar(user.id, req.body, user.avatarUrl);
    await UserModel.updateOne({ id: user.id }, { $set: { avatarUrl, "profile.avatarUrl": avatarUrl, updatedAt: new Date().toISOString() } });
    if (user.role === "creator") {
      const creator = (await CreatorModel.findOne({ userId: user.id }, { coverImages: 1 }).lean()) as { coverImages?: string[] } | null;
      // The card shows the first cover photo; the profile photo only stands in when there are none.
      await CreatorModel.updateOne({ userId: user.id }, { $set: { avatar: avatarUrl, ...(creator?.coverImages?.length ? {} : { image: avatarUrl }) } });
    }
    let verification: "submitted" | "skipped" = "skipped";
    if (can(user, "documents.upload")) {
      try {
        await uploadDocument(user, "profile_photo", req.body, req);
        verification = "submitted";
      } catch {
        /* already verified / in review / rate limited: the public photo still changes */
      }
    }
    await audit({ actor: { type: "user", id: user.id, roles: [user.role] }, action: "profile.avatar_updated", category: "account", targetType: "user", targetId: user.id, result: "success", meta: { verification }, req });
    res.status(201).json({ avatarUrl, verification });
  }),
);

/** Cover photos: swipeable 4:5 images on the creator's brand card and profile (max MAX_COVERS). */
async function setCovers(userId: string, covers: string[]) {
  const user = (await UserModel.findOne({ id: userId }, { avatarUrl: 1 }).lean()) as { avatarUrl?: string } | null;
  await UserModel.updateOne({ id: userId }, { $set: { "profile.coverImages": covers, updatedAt: new Date().toISOString() } });
  await CreatorModel.updateOne({ userId }, { $set: { coverImages: covers, ...(covers[0] ? { image: covers[0] } : user?.avatarUrl ? { image: user.avatarUrl } : {}) } });
}

accountRouter.post(
  "/cover",
  uploadLimiter,
  express.raw({ type: () => true, limit: "9mb" }),
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    need(user, "profile.update");
    if (user.role !== "creator") throw new HttpError(403, "Cover photos are for creator profiles.");
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, "Send the photo as the request body.");
    const creator = (await CreatorModel.findOne({ userId: user.id }, { coverImages: 1 }).lean()) as { coverImages?: string[] } | null;
    const covers = creator?.coverImages || [];
    if (covers.length >= MAX_COVERS) throw new HttpError(409, `You can have up to ${MAX_COVERS} cover photos. Remove one first.`);
    const url = await saveAvatar(user.id, req.body);
    const next = [...covers, url];
    await setCovers(user.id, next);
    res.status(201).json({ coverImages: next });
  }),
);

accountRouter.delete(
  "/cover",
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    need(user, "profile.update");
    const url = String(req.query.url || "");
    const creator = (await CreatorModel.findOne({ userId: user.id }, { coverImages: 1 }).lean()) as { coverImages?: string[] } | null;
    const covers = creator?.coverImages || [];
    if (!covers.includes(url)) throw new HttpError(404, "That cover photo isn't on your profile.");
    const next = covers.filter((c) => c !== url);
    await setCovers(user.id, next);
    await deleteStoredImage(url);
    res.json({ coverImages: next });
  }),
);

/** Reorder: moves one cover to the front (it becomes the card photo). */
accountRouter.post(
  "/cover/primary",
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    need(user, "profile.update");
    const url = String((req.body as { url?: string })?.url || req.query.url || "");
    const creator = (await CreatorModel.findOne({ userId: user.id }, { coverImages: 1 }).lean()) as { coverImages?: string[] } | null;
    const covers = creator?.coverImages || [];
    if (!covers.includes(url)) throw new HttpError(404, "That cover photo isn't on your profile.");
    const next = [url, ...covers.filter((c) => c !== url)];
    await setCovers(user.id, next);
    res.json({ coverImages: next });
  }),
);

accountRouter.post(
  "/application/resubmit",
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    need(user, "application.resubmit");
    const app = await ensureApplication(user);
    const now = new Date().toISOString();
    const updated = await transitionApplication({
      application: app,
      to: "pending_review",
      actor: { type: "user", id: user.id, roles: [user.role] },
      action: "application.resubmit",
      set: { userFacingReason: "", infoRequests: app.infoRequests.map((r) => ({ ...r, resolvedAt: r.resolvedAt || now })) },
      req,
    });
    void notifyApplicationStatus(updated);
    res.json({ applicationStatus: updated.status });
  }),
);

accountRouter.post(
  "/application/reapply",
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    need(user, "application.reapply");
    const app = await ensureApplication(user);
    if (app.status === "rejected" && (!app.allowReapply || (app.reapplyAfter && new Date(app.reapplyAfter).getTime() > Date.now()))) {
      throw new HttpError(403, app.allowReapply ? `You can reapply after ${app.reapplyAfter?.slice(0, 10)}.` : "Reapplying isn't available for this application. Contact support.");
    }
    const updated = await transitionApplication({
      application: app,
      to: "pending_review",
      actor: { type: "user", id: user.id, roles: [user.role] },
      action: "application.reapply",
      set: { cycle: (app.cycle || 1) + 1, userFacingReason: "", submittedAt: new Date().toISOString(), allowReapply: false },
      req,
    });
    void notifyApplicationStatus(updated);
    res.json({ applicationStatus: updated.status });
  }),
);

accountRouter.post(
  "/application/withdraw",
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    need(user, "application.withdraw");
    const app = await ensureApplication(user);
    const updated = await transitionApplication({ application: app, to: "withdrawn", actor: { type: "user", id: user.id, roles: [user.role] }, action: "application.withdraw", req });
    res.json({ applicationStatus: updated.status });
  }),
);

accountRouter.post(
  "/invitation/accept",
  route<AuthedRequest>(async (req, res) => {
    need(req.user!, "invitation.accept");
    const body = z.object({ token: z.string().max(200).optional() }).parse(req.body ?? {});
    const app = await acceptInvitation(req.user!, body.token, req);
    res.json({ applicationStatus: app.status });
  }),
);

/* ---------- Support ---------- */

accountRouter.get(
  "/support",
  route<AuthedRequest>(async (req, res) => {
    const tickets = await SupportTicketModel.find({ userId: req.user!.id }).sort({ updatedAt: -1 }).limit(50).lean();
    res.json({ tickets: tickets.map((t) => ({ id: t.id, subject: t.subject, status: t.status, messages: t.messages, createdAt: t.createdAt, updatedAt: t.updatedAt })) });
  }),
);

accountRouter.post(
  "/support",
  rateLimit({ name: "support", windowMs: 60 * 60_000, max: 10, key: (req) => (req as AuthedRequest).user?.id || req.ip || "" }),
  route<AuthedRequest>(async (req, res) => {
    need(req.user!, "support.contact");
    const body = z.object({ subject: z.string().trim().min(3).max(120), message: z.string().trim().min(5).max(4000), category: z.enum(["general", "application", "booking", "payment", "appeal", "privacy"]).default("general") }).parse(req.body);
    const now = new Date().toISOString();
    const ticket = { id: `tkt_${nanoid(10)}`, userId: req.user!.id, subject: body.subject, category: body.category, status: "open", messages: [{ from: req.user!.name, fromType: "user", text: body.message, at: now }], createdAt: now, updatedAt: now };
    await SupportTicketModel.create(ticket);
    res.status(201).json({ ticket: { id: ticket.id, subject: ticket.subject, status: ticket.status } });
  }),
);

/* ---------- Privacy (DPDP-oriented controls; legal review still required) ---------- */

accountRouter.get(
  "/privacy/consents",
  route<AuthedRequest>(async (req, res) => {
    const records = await ConsentRecordModel.find({ userId: req.user!.id }).sort({ at: -1 }).lean();
    const latest = new Map<string, { purpose: string; granted: boolean; at: string; noticeVersion?: string }>();
    for (const r of records) if (!latest.has(r.purpose as string)) latest.set(r.purpose as string, { purpose: r.purpose as string, granted: r.granted as boolean, at: r.at as string, noticeVersion: r.noticeVersion as string });
    res.json({ consents: [...latest.values()], history: records.map((r) => ({ purpose: r.purpose, granted: r.granted, at: r.at, noticeVersion: r.noticeVersion })) });
  }),
);

accountRouter.post(
  "/privacy/consents",
  route<AuthedRequest>(async (req, res) => {
    const body = z.object({ purpose: z.enum(["privacy_notice", "marketing_email", "location_sharing", "identity_verification", "analytics"]), granted: z.boolean(), noticeVersion: z.string().max(40).optional() }).parse(req.body);
    const record = { id: `con_${nanoid(10)}`, userId: req.user!.id, purpose: body.purpose, granted: body.granted, noticeVersion: body.noticeVersion, at: new Date().toISOString(), ip: req.ip };
    await ConsentRecordModel.create(record);
    await audit({ actor: { type: "user", id: req.user!.id, roles: [req.user!.role] }, action: body.granted ? "privacy.consent_granted" : "privacy.consent_withdrawn", category: "privacy", targetType: "user", targetId: req.user!.id, meta: { purpose: body.purpose }, req });
    res.status(201).json({ ok: true });
  }),
);

/** Data access request: the user's own records as JSON (no other users' data, no secrets). */
accountRouter.get(
  "/privacy/export",
  rateLimit({ name: "privacy-export", windowMs: 60 * 60_000, max: 5, key: (req) => (req as AuthedRequest).user?.id || req.ip || "" }),
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    const creator = user.role === "creator" ? await CreatorModel.findOne({ userId: user.id }, { _id: 0 }).lean() : null;
    const [bookings, campaigns, ledger, docs, consents, tickets, inbox] = await Promise.all([
      BookingModel.find(user.role === "brand" ? { brandUserId: user.id } : { creatorUserId: user.id }, { _id: 0, startOtpHash: 0 }).lean(),
      CampaignModel.find({ ownerUserId: user.id }, { _id: 0 }).lean(),
      TransactionModel.find({ creatorUserId: user.id }, { _id: 0 }).lean(),
      UserDocumentModel.find({ userId: user.id, deletedAt: { $exists: false } }).lean(),
      ConsentRecordModel.find({ userId: user.id }, { _id: 0, ip: 0 }).lean(),
      SupportTicketModel.find({ userId: user.id }, { _id: 0 }).lean(),
      MessageModel.find({ userId: user.id }, { _id: 0 }).lean(),
    ]);
    await audit({ actor: { type: "user", id: user.id, roles: [user.role] }, action: "privacy.self_export", category: "privacy", targetType: "user", targetId: user.id, req });
    res.setHeader("Content-Disposition", `attachment; filename="orbitly-my-data-${new Date().toISOString().slice(0, 10)}.json"`);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      exportedAt: new Date().toISOString(),
      account: { ...publicUser(user), accountStatus: accountStatusOf(user), applicationStatus: applicationStatusOf(user), createdAt: user.createdAt, phone: user.phone, city: user.city },
      creatorProfile: creator,
      bookings,
      campaigns,
      earningsLedger: ledger,
      documents: docs.map((d) => publicDocument(lean<DocumentRecord>(d))),
      consents,
      supportTickets: tickets,
      inbox,
    });
  }),
);

accountRouter.post(
  "/privacy/requests",
  rateLimit({ name: "privacy-req", windowMs: 24 * 60 * 60_000, max: 10, key: (req) => (req as AuthedRequest).user?.id || req.ip || "" }),
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    need(user, "privacy.request");
    const body = z.object({ type: z.enum(["access", "correction", "deletion", "consent_withdrawal"]), details: z.string().trim().max(2000).optional(), confirm: z.boolean().optional() }).parse(req.body);
    if (await PrivacyRequestModel.exists({ userId: user.id, type: body.type, status: "open" })) throw new HttpError(409, "You already have an open request of this type.");
    if (body.type === "deletion") {
      if (!body.confirm) throw new HttpError(400, "Confirm that you want your account deleted.");
      await changeAccountStatus({ user, to: "deletion_pending", actor: { type: "user", id: user.id, roles: [user.role] }, reason: "User requested account deletion", action: "privacy.deletion_requested", req });
    }
    const request = { id: `prv_${nanoid(10)}`, userId: user.id, type: body.type, details: body.details, status: "open", createdAt: new Date().toISOString() };
    await PrivacyRequestModel.create(request);
    res.status(201).json({ request: { id: request.id, type: request.type, status: request.status } });
  }),
);

accountRouter.post(
  "/deactivate",
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    const body = z.object({ confirm: z.literal(true) }).parse(req.body);
    void body;
    await changeAccountStatus({ user, to: "deactivated", actor: { type: "user", id: user.id, roles: [user.role] }, reason: "User deactivated their account", action: "account.self_deactivate", req });
    res.json({ accountStatus: "deactivated" });
  }),
);

/** Reactivate a self-deactivated account, or cancel a pending deletion. */
accountRouter.post(
  "/reactivate",
  route<AuthedRequest>(async (req, res) => {
    const user = req.user!;
    const status = accountStatusOf(user);
    if (status === "deactivated") need(user, "account.reactivate");
    else if (status === "deletion_pending") need(user, "account.cancel_deletion");
    else throw new HttpError(422, "Your account is not deactivated.");
    const to = user.applicationStatus === "approved" ? "active" : "restricted";
    await changeAccountStatus({ user, to, actor: { type: "user", id: user.id, roles: [user.role] }, reason: status === "deactivated" ? "User reactivated" : "User cancelled deletion", action: status === "deactivated" ? "account.self_reactivate" : "privacy.deletion_cancelled", req });
    if (status === "deletion_pending") await PrivacyRequestModel.updateMany({ userId: user.id, type: "deletion", status: "open" }, { $set: { status: "rejected", resolution: "Cancelled by the user", resolvedAt: new Date().toISOString() } });
    const fresh = lean<User | null>(await UserModel.findOne({ id: user.id }).lean());
    res.json({ accountStatus: fresh?.accountStatus });
  }),
);
