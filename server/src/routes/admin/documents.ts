/** Document review and access. Every open/download is audited; files are only reachable via 2-minute signed links. */
import { Router, type Response } from "express";
import { z } from "zod";
import { UserModel, lean } from "../../db/models.js";
import { AdminSessionModel, ApplicationModel, UserDocumentModel } from "../../admin/models.js";
import { audit } from "../../admin/audit.js";
import { route } from "../../admin/http.js";
import { type AdminRequest, actorOf, hasPermission, permissionsOf, requireAdmin, requirePermission, rolesFor, scopeOf, stepUpFresh } from "../../admin/session.js";
import { HttpError } from "../../services/txn.js";
import { findDocument, publicDocument, transitionDocument } from "../../services/documents.js";
import { readDecrypted, signDocumentLink, verifyDocumentLink } from "../../services/documentStorage.js";
import type { DocumentRecord } from "../../services/verification.js";
import { AdminUserModel } from "../../admin/models.js";

export const adminDocumentsRouter = Router();

async function assertDocScope(adminId: string, scope: "all" | "assigned", doc: DocumentRecord) {
  if (scope !== "assigned") return;
  const assigned = await ApplicationModel.exists({ userId: doc.userId, assignedReviewerId: adminId });
  if (!assigned) throw new HttpError(403, "This document belongs to an application that isn't assigned to you.", "NOT_ASSIGNED");
}

async function loadDoc(req: AdminRequest) {
  const doc = await findDocument(req.params.id);
  if (!doc) throw new HttpError(404, "Document not found");
  await assertDocScope(req.admin!.id, req.admin!.scope, doc);
  return doc;
}

/**
 * The file stream is opened by <img>/<iframe>, which can't send the Bearer header, so it
 * authenticates with the signed link instead — then re-checks the session, the admin's
 * status, permission and scope, exactly like a normal request.
 */
adminDocumentsRouter.get(
  "/:id/file",
  route<AdminRequest>(async (req, res: Response) => {
    const token = String(req.query.t || "");
    const link = await verifyDocumentLink(token).catch(() => {
      throw new HttpError(401, "This link has expired. Open the document again.");
    });
    if (link.documentId !== req.params.id) throw new HttpError(401, "Invalid link");
    const session = await AdminSessionModel.findOne({ id: link.sessionId, adminId: link.adminId }).lean();
    if (!session || session.revokedAt || new Date(session.expiresAt as string).getTime() < Date.now()) throw new HttpError(401, "Session ended");
    const admin = await AdminUserModel.findOne({ id: link.adminId, status: "active" }).lean();
    if (!admin) throw new HttpError(401, "Access revoked");
    const roles = await rolesFor(admin.roleIds as string[]);
    const perms = permissionsOf(roles);
    const needed = link.disposition === "attachment" ? "documents.download" : "documents.read";
    if (!perms.has(needed)) throw new HttpError(403, "Forbidden");
    const doc = await findDocument(req.params.id);
    if (!doc) throw new HttpError(404, "Document not found");
    await assertDocScope(link.adminId, scopeOf(roles), doc);
    if (doc.scanStatus === "infected") throw new HttpError(410, "Quarantined");
    const data = await readDecrypted(doc.storageKey);
    await audit({
      actor: { type: "admin", id: link.adminId, roles: admin.roleIds as string[], sessionId: link.sessionId },
      action: link.disposition === "attachment" ? "document.download" : "document.view",
      category: "document",
      targetType: "document",
      targetId: doc.id,
      meta: { userId: doc.userId, type: doc.type, version: doc.version },
      req,
    });
    res.setHeader("Content-Type", doc.mimeType || "application/octet-stream");
    res.setHeader("Content-Length", String(data.length));
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("X-Content-Type-Options", "nosniff");
    // Override the API's default-src 'none' so the browser may render the image/PDF itself; still no scripts.
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" }[doc.mimeType || ""] || "bin";
    res.setHeader("Content-Disposition", `${link.disposition}; filename="${doc.type}-v${doc.version}.${ext}"`);
    res.end(data);
  }),
);

adminDocumentsRouter.use(requireAdmin);

adminDocumentsRouter.get(
  "/queue",
  requirePermission("documents.read"),
  route<AdminRequest>(async (req, res) => {
    const filter: Record<string, unknown> = { status: { $in: ["pending_review", "under_review", "uploaded"] }, supersededBy: { $exists: false }, deletedAt: { $exists: false } };
    if (req.admin!.scope === "assigned") {
      const ids = (await ApplicationModel.find({ assignedReviewerId: req.admin!.id }, { userId: 1 }).lean()).map((a) => a.userId);
      filter.userId = { $in: ids };
    }
    const docs = (await UserDocumentModel.find(filter).sort({ uploadedAt: 1 }).limit(200).lean()).map((d) => lean<DocumentRecord>(d));
    // Reviewers work by person, not by id: include who uploaded it.
    const owners = await UserModel.find({ id: { $in: [...new Set(docs.map((d) => d.userId))] } }, { id: 1, name: 1, displayName: 1, role: 1, email: 1 }).lean();
    const ownerById = new Map(owners.map((u) => [u.id as string, u]));
    res.json({
      documents: docs.map((d) => {
        const owner = ownerById.get(d.userId);
        return { ...publicDocument(d), userId: d.userId, rev: d.rev, userName: (owner?.displayName || owner?.name || "") as string, userRole: (owner?.role || "") as string };
      }),
    });
  }),
);

adminDocumentsRouter.get(
  "/:id",
  requirePermission("documents.read"),
  route<AdminRequest>(async (req, res) => {
    const doc = await loadDoc(req);
    const versions = (await UserDocumentModel.find({ userId: doc.userId, type: doc.type }).sort({ version: -1 }).lean()).map((d) => lean<DocumentRecord>(d));
    res.json({
      document: { ...publicDocument(doc), userId: doc.userId, rev: doc.rev, reviewerId: doc.reviewerId, history: doc.history, scanDetail: (doc as { scanDetail?: string }).scanDetail },
      versions: versions.map((v) => ({ ...publicDocument(v), deleted: Boolean(v.deletedAt) })),
      canDownload: hasPermission(req, "documents.download"),
    });
  }),
);

adminDocumentsRouter.post(
  "/:id/link",
  requirePermission("documents.read"),
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ disposition: z.enum(["inline", "attachment"]).default("inline") }).parse(req.body ?? {});
    if (body.disposition === "attachment") {
      if (!hasPermission(req, "documents.download")) throw new HttpError(403, "Downloading needs the documents.download permission.", "FORBIDDEN");
      if (!stepUpFresh(req)) throw new HttpError(403, "Confirm with your authenticator code to download.", "STEP_UP_REQUIRED");
    }
    const doc = await loadDoc(req);
    if (doc.scanStatus === "infected") throw new HttpError(410, "This file was quarantined.");
    if (!["clean", "not_scanned"].includes(doc.scanStatus)) throw new HttpError(423, "This file hasn't passed the malware scan yet.", "NOT_SCANNED");
    const token = await signDocumentLink({ documentId: doc.id, adminId: req.admin!.id, sessionId: req.admin!.sessionId, disposition: body.disposition });
    res.json({ url: `/api/admin/documents/${encodeURIComponent(doc.id)}/file?t=${encodeURIComponent(token)}`, expiresInSeconds: 120, mimeType: doc.mimeType });
  }),
);

const decision = z.object({ expectedRev: z.number().int().min(0), reason: z.string().trim().max(1000).optional(), expiresAt: z.string().max(40).optional() });

async function decide(req: AdminRequest, res: Response, to: "under_review" | "verified" | "rejected" | "replacement_required" | "revoked", action: string) {
  const body = decision.parse(req.body);
  const doc = await loadDoc(req);
  let expiresAt: string | undefined;
  if (body.expiresAt) {
    const parsed = new Date(body.expiresAt);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() < Date.now()) throw new HttpError(400, "Expiry must be a future date.");
    expiresAt = parsed.toISOString();
  }
  const updated = await transitionDocument({ doc, to, expectedRev: body.expectedRev, actor: actorOf(req), action, reason: body.reason, expiresAt, req });
  res.json({ document: { ...publicDocument(updated), rev: updated.rev, history: updated.history } });
}

adminDocumentsRouter.post("/:id/start-review", requirePermission("documents.verify"), route<AdminRequest>((req, res) => decide(req, res, "under_review", "document.start_review")));
adminDocumentsRouter.post("/:id/verify", requirePermission("documents.verify"), route<AdminRequest>((req, res) => decide(req, res, "verified", "document.verify")));
adminDocumentsRouter.post("/:id/reject", requirePermission("documents.reject"), route<AdminRequest>((req, res) => decide(req, res, "rejected", "document.reject")));
adminDocumentsRouter.post("/:id/request-replacement", requirePermission("documents.reject"), route<AdminRequest>((req, res) => decide(req, res, "replacement_required", "document.request_replacement")));
adminDocumentsRouter.post("/:id/revoke", requirePermission("documents.reject", "documents.verify"), route<AdminRequest>((req, res) => decide(req, res, "revoked", "document.revoke")));
