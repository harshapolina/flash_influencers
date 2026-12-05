/** Document lifecycle: upload → scan → review (verify / reject / replacement) → expiry → retention. */
import { nanoid } from "nanoid";
import type { Request } from "express";
import { UserModel, lean } from "../db/models.js";
import type { User } from "../db/types.js";
import { UserDocumentModel } from "../admin/models.js";
import { audit, newAuditId, type AuditActor } from "../admin/audit.js";
import { sha256 } from "../admin/crypto.js";
import { config } from "../config.js";
import { HttpError } from "./txn.js";
import { saveEncrypted, scanBuffer, secureDelete, validateUpload } from "./documentStorage.js";
import { DOCUMENT_TYPES, type DocumentRecord, type DocumentType, currentDocuments, listRequirements, refreshVerificationFlags } from "./verification.js";
import { notifyAccount } from "./notify.js";

export const DOCUMENT_STATUSES = [
  "uploaded",
  "pending_review",
  "under_review",
  "verified",
  "rejected",
  "replacement_required",
  "expired",
  "revoked",
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

const DOC_TRANSITIONS: Record<DocumentStatus, DocumentStatus[]> = {
  uploaded: ["pending_review", "rejected"],
  pending_review: ["under_review", "verified", "rejected", "replacement_required"],
  under_review: ["verified", "rejected", "replacement_required", "pending_review"],
  verified: ["revoked", "expired", "replacement_required"],
  rejected: [],
  replacement_required: [],
  expired: [],
  revoked: [],
};

const RETENTION_DAYS = Number(process.env.DOCUMENT_RETENTION_DAYS || 180);
const UPLOADS_PER_HOUR = 20;
const REPLACEABLE = new Set(["rejected", "replacement_required", "expired", "revoked", "uploaded", "pending_review"]);

export async function uploadDocument(user: User, type: DocumentType, buf: Buffer, req?: Request) {
  const mimeType = validateUpload(buf);
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const recent = await UserDocumentModel.countDocuments({ userId: user.id, uploadedAt: { $gte: hourAgo } });
  if (recent >= UPLOADS_PER_HOUR) throw new HttpError(429, "Too many uploads. Try again in an hour.");

  const current = (await currentDocuments(user.id)).get(type);
  if (current && !REPLACEABLE.has(current.status)) {
    throw new HttpError(409, `Your ${DOCUMENT_TYPES[type]} is ${current.status.replace(/_/g, " ")}. It can be replaced once it expires or a reviewer asks for a new one.`, "NOT_REPLACEABLE");
  }

  const scan = await scanBuffer(buf);
  const now = new Date().toISOString();
  const id = `doc_${nanoid(14)}`;
  if (scan.status === "infected") {
    await audit({ actor: { type: "user", id: user.id, roles: [user.role] }, action: "document.upload_blocked_malware", category: "security", targetType: "user", targetId: user.id, result: "denied", meta: { type, detail: scan.detail }, req });
    throw new HttpError(422, "This file failed the malware check and was discarded.", "MALWARE");
  }

  const storageKey = nanoid(24).replace(/[^A-Za-z0-9_-]/g, "_");
  await saveEncrypted(storageKey, buf);

  // Quarantine: only clean files (or unscanned where policy allows) enter review.
  const releasable = scan.status === "clean" || (scan.status === "not_scanned" && config.allowUnscannedDocuments);
  const status: DocumentStatus = releasable ? "pending_review" : "uploaded";
  const requirement = (await listRequirements(user.role)).find((r) => r.documentType === type);

  const doc = {
    id,
    userId: user.id,
    type,
    version: (current?.version || 0) + 1,
    status,
    rev: 0,
    storageKey,
    mimeType,
    size: buf.length,
    sha256: sha256(buf),
    scanStatus: scan.status,
    scanDetail: scan.detail,
    uploadedAt: now,
    history: [{ from: "not_submitted", to: status, by: user.id, byType: "user", at: now }],
  };
  await UserDocumentModel.create(doc);
  if (current) {
    await UserDocumentModel.updateOne(
      { id: current.id },
      { $set: { supersededBy: id, retentionUntil: new Date(Date.now() + RETENTION_DAYS * 86400_000).toISOString() } },
    );
  }
  await audit({
    actor: { type: "user", id: user.id, roles: [user.role] },
    action: current ? "document.replace" : "document.upload",
    category: "document",
    targetType: "document",
    targetId: id,
    after: { type, version: doc.version, status, scanStatus: scan.status, size: buf.length, mimeType },
    meta: { userId: user.id, requirement: requirement?.key, previousDocumentId: current?.id },
    req,
  });
  await refreshVerificationFlags(user.id);
  return publicDocument(doc as unknown as DocumentRecord);
}

/** What a user (or a list view) may see about a document: never the storage key. */
export function publicDocument(doc: DocumentRecord) {
  return {
    id: doc.id,
    type: doc.type,
    label: DOCUMENT_TYPES[doc.type as DocumentType] || doc.type,
    version: doc.version,
    status: doc.status,
    mimeType: doc.mimeType,
    size: doc.size,
    scanStatus: doc.scanStatus,
    uploadedAt: doc.uploadedAt,
    expiresAt: doc.expiresAt,
    reviewedAt: doc.reviewedAt,
    rejectionReason: doc.rejectionReason,
    superseded: Boolean(doc.supersededBy),
  };
}

export async function findDocument(id: string) {
  return lean<DocumentRecord | null>(await UserDocumentModel.findOne({ id, deletedAt: { $exists: false } }).lean());
}

const USER_COPY: Partial<Record<DocumentStatus, (label: string, reason?: string) => { title: string; body: string }>> = {
  verified: (label) => ({ title: "Document verified", body: `Your ${label} has been verified.` }),
  rejected: (label, reason) => ({ title: "Document not accepted", body: `Your ${label} wasn't accepted${reason ? `: ${reason}` : ""}. Upload a new one in the app.` }),
  replacement_required: (label, reason) => ({ title: "Please upload a new document", body: `We need a new ${label}${reason ? `: ${reason}` : ""}.` }),
  expired: (label) => ({ title: "Document expired", body: `Your ${label} has expired. Upload a current one to keep full access.` }),
  revoked: (label, reason) => ({ title: "Document verification withdrawn", body: `Verification of your ${label} was withdrawn${reason ? `: ${reason}` : ""}.` }),
};

export async function transitionDocument(opts: {
  doc: DocumentRecord;
  to: DocumentStatus;
  expectedRev: number;
  actor: AuditActor;
  action: string;
  reason?: string;
  expiresAt?: string;
  req?: Request;
}) {
  const { doc, to } = opts;
  const from = doc.status as DocumentStatus;
  if (!DOC_TRANSITIONS[from]?.includes(to)) {
    throw new HttpError(422, `A document can't go from ${from} to ${to}.`, "INVALID_TRANSITION");
  }
  if (opts.expectedRev !== doc.rev) throw new HttpError(409, "This document changed since you opened it. Reload and try again.", "STALE_VERSION");
  if (["rejected", "replacement_required", "revoked"].includes(to) && (!opts.reason || opts.reason.trim().length < 5)) {
    throw new HttpError(400, "A reason (5+ characters) is required.");
  }
  if (to === "verified" && doc.scanStatus !== "clean" && !(doc.scanStatus === "not_scanned" && config.allowUnscannedDocuments)) {
    throw new HttpError(422, "This document hasn't passed the malware scan yet.", "NOT_SCANNED");
  }
  const now = new Date().toISOString();
  const auditId = newAuditId();
  let expiresAt = opts.expiresAt;
  if (to === "verified" && !expiresAt) {
    const user = lean<User | null>(await UserModel.findOne({ id: doc.userId }).lean());
    const requirement = user ? (await listRequirements(user.role)).find((r) => r.documentType === doc.type) : undefined;
    if (requirement?.validityDays) expiresAt = new Date(Date.now() + requirement.validityDays * 86400_000).toISOString();
  }
  const set: Record<string, unknown> = { status: to };
  if (opts.actor.type === "admin" && to !== "expired") {
    set.reviewerId = opts.actor.id;
    set.reviewedAt = now;
  }
  if (to === "verified") {
    set.rejectionReason = "";
    if (expiresAt) set.expiresAt = expiresAt;
  }
  if (["rejected", "replacement_required", "revoked"].includes(to)) {
    set.rejectionReason = opts.reason?.trim();
    set.retentionUntil = new Date(Date.now() + RETENTION_DAYS * 86400_000).toISOString();
  }
  const updated = await UserDocumentModel.findOneAndUpdate(
    { id: doc.id, rev: doc.rev, status: from },
    { $set: set, $inc: { rev: 1 }, $push: { history: { from, to, by: opts.actor.id, byType: opts.actor.type, at: now, reason: opts.reason, auditId } } },
    { new: true },
  ).lean();
  if (!updated) throw new HttpError(409, "Another reviewer just changed this document. Reload and try again.", "CONCURRENT_UPDATE");

  await audit({
    id: auditId,
    actor: opts.actor,
    action: opts.action,
    category: "document",
    targetType: "document",
    targetId: doc.id,
    before: { status: from },
    after: { status: to, expiresAt },
    reason: opts.reason,
    meta: { userId: doc.userId, type: doc.type, version: doc.version },
    req: opts.req,
  }).catch((error) => console.error("AUDIT WRITE FAILED after document transition", doc.id, error));

  await refreshVerificationFlags(doc.userId);
  const copy = USER_COPY[to];
  if (copy) {
    const user = lean<User | null>(await UserModel.findOne({ id: doc.userId }).lean());
    if (user) {
      const text = copy(DOCUMENT_TYPES[doc.type as DocumentType] || "document", opts.reason);
      void notifyAccount(user, text.title, text.body, `doc:${doc.id}:${to}`);
    }
  }
  return lean<DocumentRecord>(updated);
}

/** Marks verified documents past expiry as expired; warns 14 days ahead; purges past-retention files. */
export async function runDocumentSweeps() {
  const now = new Date();
  const nowIso = now.toISOString();
  const expiring = (await UserDocumentModel.find({ status: "verified", expiresAt: { $lte: nowIso }, supersededBy: { $exists: false } }).lean()).map((d) =>
    lean<DocumentRecord>(d),
  );
  for (const doc of expiring) {
    try {
      await transitionDocument({ doc, to: "expired", expectedRev: doc.rev, actor: { type: "system", id: "document-expiry" }, action: "document.expire" });
    } catch (error) {
      console.warn("expire failed", doc.id, error);
    }
  }
  const soon = new Date(now.getTime() + 14 * 86400_000).toISOString();
  const warn = (await UserDocumentModel.find({ status: "verified", expiresAt: { $gt: nowIso, $lte: soon }, supersededBy: { $exists: false } }).lean()).map((d) =>
    lean<DocumentRecord>(d),
  );
  for (const doc of warn) {
    const user = lean<User | null>(await UserModel.findOne({ id: doc.userId }).lean());
    if (!user) continue;
    const label = DOCUMENT_TYPES[doc.type as DocumentType] || "document";
    await notifyAccount(user, "Document expiring soon", `Your ${label} expires on ${doc.expiresAt!.slice(0, 10)}. Upload a current one to avoid interruptions.`, `doc:${doc.id}:expiry-warning`);
  }
  const purge = (await UserDocumentModel.find({ retentionUntil: { $lte: nowIso }, deletedAt: { $exists: false } }).lean()).map((d) => lean<DocumentRecord>(d));
  for (const doc of purge) {
    await secureDelete(doc.storageKey);
    await UserDocumentModel.updateOne({ id: doc.id }, { $set: { deletedAt: nowIso } });
    await audit({ actor: { type: "system", id: "retention" }, action: "document.purge", category: "privacy", targetType: "document", targetId: doc.id, meta: { userId: doc.userId, type: doc.type } });
  }
  return { expired: expiring.length, warned: warn.length, purged: purge.length };
}
