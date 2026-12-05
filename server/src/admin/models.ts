/**
 * Collections for platform administration: admins and their sessions, roles, the
 * application review workflow, documents, waitlist, audit trail, activity and privacy.
 *
 * All ids are app-level string ids (like the rest of the codebase), not Mongo _ids.
 */
import mongoose, { Schema } from "mongoose";

const str = String;

/* ---------- Administrators ---------- */

const AdminUserSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    email: { type: str, required: true, unique: true },
    name: { type: str, required: true },
    roleIds: { type: [str], default: [] },
    status: { type: str, enum: ["invited", "active", "suspended", "revoked"], default: "invited" },
    emailVerified: { type: Boolean, default: false },
    passwordHash: { type: str, default: "" },
    passwordChangedAt: str,
    /** TOTP secret, AES-GCM encrypted with the admin secret. */
    mfaSecretEnc: str,
    mfaEnabled: { type: Boolean, default: false },
    /** Last TOTP time-step accepted, so one code can't be replayed. */
    lastTotpStep: { type: Number, default: 0 },
    recoveryCodeHashes: { type: [str], default: [] },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: str,
    lastLoginAt: str,
    inviteTokenHash: { type: str, index: true, sparse: true },
    inviteExpiresAt: str,
    invitedBy: str,
    createdAt: { type: str, required: true },
    updatedAt: { type: str, required: true },
  },
  { versionKey: false },
);

const AdminRoleSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    name: { type: str, required: true },
    description: str,
    permissions: { type: [str], default: [] },
    /** "assigned": reviewer-scoped roles only see applications/documents assigned to them. */
    scope: { type: str, enum: ["all", "assigned"], default: "all" },
    system: { type: Boolean, default: false },
    createdAt: str,
    updatedAt: str,
  },
  { versionKey: false },
);

const AdminSessionSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    adminId: { type: str, required: true, index: true },
    refreshHash: { type: str, required: true, index: true },
    previousRefreshHashes: { type: [str], default: [] },
    createdAt: { type: str, required: true },
    lastSeenAt: str,
    expiresAt: { type: str, required: true },
    revokedAt: str,
    revokeReason: str,
    ip: str,
    userAgent: str,
    mfaVerifiedAt: str,
    stepUpAt: str,
  },
  { versionKey: false },
);

/* ---------- Application review ---------- */

const TransitionSchema = new Schema(
  {
    from: str,
    to: str,
    by: str,
    byType: { type: str, enum: ["admin", "user", "system"] },
    at: str,
    reason: str,
    auditId: str,
  },
  { _id: false },
);

const ApplicationSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    userId: { type: str, required: true, unique: true },
    role: { type: str, enum: ["brand", "creator"], required: true },
    status: { type: str, required: true, index: true },
    /** Optimistic concurrency: every transition requires the version it read. */
    version: { type: Number, default: 0 },
    cycle: { type: Number, default: 1 },
    cityKey: { type: str, index: true },
    category: str,
    assignedReviewerId: { type: str, index: true },
    assignedAt: str,
    submittedAt: { type: str, index: true },
    reviewStartedAt: str,
    decidedAt: str,
    decidedBy: str,
    escalated: { type: Boolean, default: false },
    escalationReason: str,
    /** Shown to the user: why more info is needed / why rejected / waitlisted. */
    userFacingReason: str,
    infoRequests: {
      type: [
        new Schema(
          {
            id: str,
            message: str,
            items: [str],
            requestedBy: str,
            requestedAt: str,
            resolvedAt: str,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    allowReapply: { type: Boolean, default: false },
    reapplyAfter: str,
    overrides: {
      type: [
        new Schema(
          { requirementKeys: [str], reason: str, by: str, approvedBy: str, at: str, auditId: str },
          { _id: false },
        ),
      ],
      default: [],
    },
    history: { type: [TransitionSchema], default: [] },
    createdAt: str,
    updatedAt: str,
  },
  { versionKey: false },
);
ApplicationSchema.index({ status: 1, role: 1, submittedAt: 1 });

/** Maker-checker: a high-risk requirement override waiting for a second admin. */
const OverrideRequestSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    applicationId: { type: str, required: true, index: true },
    userId: str,
    requirementKeys: [str],
    reason: str,
    requestedBy: str,
    requestedAt: str,
    status: { type: str, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending", index: true },
    decidedBy: str,
    decidedAt: str,
    decisionReason: str,
  },
  { versionKey: false },
);

const VerificationRequirementSchema = new Schema(
  {
    key: { type: str, required: true, unique: true },
    role: { type: str, enum: ["brand", "creator"], required: true },
    label: { type: str, required: true },
    description: str,
    kind: { type: str, enum: ["document", "email", "phone", "social", "profile_field"], required: true },
    documentType: str,
    profileField: str,
    mandatory: { type: Boolean, default: false },
    /** Only for these brand business types (empty = all). */
    businessTypes: { type: [str], default: [] },
    overridable: { type: Boolean, default: true },
    /** Overriding a high-risk requirement needs a second admin. */
    highRisk: { type: Boolean, default: false },
    /** Documents of this type expire after N days (0 = never). */
    validityDays: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    updatedAt: str,
    updatedBy: str,
  },
  { versionKey: false },
);

/* ---------- Documents ---------- */

const UserDocumentSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    userId: { type: str, required: true, index: true },
    type: { type: str, required: true },
    version: { type: Number, default: 1 },
    status: { type: str, required: true, index: true },
    /** Bumped on every review transition for concurrency control. */
    rev: { type: Number, default: 0 },
    storageKey: { type: str, required: true },
    mimeType: str,
    size: Number,
    sha256: str,
    scanStatus: { type: str, enum: ["pending", "clean", "infected", "not_scanned", "error"], default: "pending" },
    scanDetail: str,
    uploadedAt: { type: str, required: true },
    expiresAt: str,
    reviewerId: str,
    reviewedAt: str,
    rejectionReason: str,
    supersededBy: str,
    retentionUntil: str,
    deletedAt: str,
    history: { type: [TransitionSchema], default: [] },
  },
  { versionKey: false },
);
UserDocumentSchema.index({ userId: 1, type: 1, version: -1 });

/* ---------- Waitlist ---------- */

const WaitlistEntrySchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    userId: { type: str, required: true, index: true },
    role: { type: str, enum: ["brand", "creator"], required: true },
    cityKey: { type: str, index: true },
    city: str,
    category: str,
    reason: { type: str, required: true },
    reasonNote: str,
    priority: { type: Number, default: 50 },
    priorityCategory: { type: str, default: "standard" },
    status: {
      type: str,
      enum: ["waiting", "invited", "admitted", "removed", "returned", "rejected"],
      default: "waiting",
      index: true,
    },
    assignedReviewerId: str,
    enteredAt: { type: str, required: true },
    admittedAt: str,
    closedAt: str,
    history: { type: [TransitionSchema], default: [] },
  },
  { versionKey: false },
);
WaitlistEntrySchema.index({ role: 1, cityKey: 1, status: 1, priority: -1, enteredAt: 1 });
// One open waitlist entry per user.
WaitlistEntrySchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["waiting", "invited"] } }, name: "one_open_entry" },
);

const WaitlistInvitationSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    entryId: { type: str, required: true, index: true },
    userId: { type: str, required: true, index: true },
    tokenHash: { type: str, required: true, unique: true },
    status: { type: str, enum: ["sent", "accepted", "expired", "revoked"], default: "sent" },
    sentAt: str,
    sentBy: str,
    expiresAt: str,
    acceptedAt: str,
    resendCount: { type: Number, default: 0 },
  },
  { versionKey: false },
);

/** Atomic admission counters per role/city/category so limits hold under concurrency. */
const CapacityCounterSchema = new Schema(
  {
    key: { type: str, required: true, unique: true },
    admitted: { type: Number, default: 0 },
    updatedAt: str,
  },
  { versionKey: false },
);

/* ---------- Audit, activity, notes, support, privacy ---------- */

const AuditLogSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    seq: { type: Number, required: true, unique: true },
    at: { type: str, required: true, index: true },
    actorType: { type: str, enum: ["admin", "user", "system"], required: true },
    actorId: { type: str, index: true },
    // No default: Mongoose would otherwise store [] for users/system and break the seal.
    actorRoles: { type: [str], default: undefined },
    action: { type: str, required: true, index: true },
    category: { type: str, index: true },
    targetType: str,
    targetId: { type: str, index: true },
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    reason: str,
    requestId: str,
    sessionId: str,
    ip: str,
    userAgent: str,
    result: { type: str, enum: ["success", "failure", "denied"], default: "success", index: true },
    meta: Schema.Types.Mixed,
    /** HMAC over the record (incl. seq) so edits and gaps are detectable. */
    mac: { type: str, required: true },
  },
  // minimize:false keeps empty objects ({}), so what is stored is exactly what was sealed.
  { versionKey: false, minimize: false },
);
// Append-only: refuse every update/delete path Mongoose offers on this model.
for (const op of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const) {
  AuditLogSchema.pre(op, function () {
    throw new Error("Audit log is append-only");
  });
}

const CounterSchema = new Schema({ key: { type: str, unique: true }, value: Number }, { versionKey: false });

const UserActivitySchema = new Schema(
  {
    userId: { type: str, required: true },
    day: { type: str, required: true },
    role: str,
    firstAt: str,
    lastAt: str,
  },
  { versionKey: false },
);
UserActivitySchema.index({ userId: 1, day: 1 }, { unique: true });
UserActivitySchema.index({ day: 1, role: 1 });

const AdminNoteSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    userId: { type: str, required: true, index: true },
    adminId: str,
    adminName: str,
    text: { type: str, required: true },
    createdAt: str,
  },
  { versionKey: false },
);

const SupportTicketSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    userId: { type: str, required: true, index: true },
    subject: str,
    category: { type: str, default: "general" },
    status: { type: str, enum: ["open", "in_progress", "resolved", "closed"], default: "open", index: true },
    messages: {
      type: [new Schema({ from: str, fromType: str, text: str, at: str }, { _id: false })],
      default: [],
    },
    assignedAdminId: str,
    createdAt: str,
    updatedAt: str,
  },
  { versionKey: false },
);

const ConsentRecordSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    userId: { type: str, required: true, index: true },
    purpose: { type: str, required: true },
    granted: { type: Boolean, required: true },
    noticeVersion: str,
    at: str,
    ip: str,
  },
  { versionKey: false },
);

const PrivacyRequestSchema = new Schema(
  {
    id: { type: str, required: true, unique: true },
    userId: { type: str, required: true, index: true },
    type: { type: str, enum: ["access", "correction", "deletion", "consent_withdrawal"], required: true },
    details: str,
    status: { type: str, enum: ["open", "completed", "rejected"], default: "open", index: true },
    createdAt: str,
    resolvedAt: str,
    resolvedBy: str,
    resolution: str,
  },
  { versionKey: false },
);

/** Every delivery attempt of a notification (in-app, push, email, sms). */
const NotificationDeliverySchema = new Schema(
  {
    notificationId: { type: str, index: true },
    userId: { type: str, index: true },
    channel: { type: str, enum: ["in_app", "push", "email", "sms"] },
    status: { type: str, enum: ["sent", "failed", "skipped"] },
    detail: str,
    attempts: Number,
    at: str,
  },
  { versionKey: false },
);

function model(name: string, schema: Schema) {
  return mongoose.models[name] || mongoose.model(name, schema);
}

export const AdminUserModel = model("AdminUser", AdminUserSchema);
export const AdminRoleModel = model("AdminRole", AdminRoleSchema);
export const AdminSessionModel = model("AdminSession", AdminSessionSchema);
export const ApplicationModel = model("Application", ApplicationSchema);
export const OverrideRequestModel = model("OverrideRequest", OverrideRequestSchema);
export const VerificationRequirementModel = model("VerificationRequirement", VerificationRequirementSchema);
export const UserDocumentModel = model("UserDocument", UserDocumentSchema);
export const WaitlistEntryModel = model("WaitlistEntry", WaitlistEntrySchema);
export const WaitlistInvitationModel = model("WaitlistInvitation", WaitlistInvitationSchema);
export const CapacityCounterModel = model("CapacityCounter", CapacityCounterSchema);
export const AuditLogModel = model("AuditLog", AuditLogSchema);
export const CounterModel = model("Counter", CounterSchema);
export const UserActivityModel = model("UserActivity", UserActivitySchema);
export const AdminNoteModel = model("AdminNote", AdminNoteSchema);
export const SupportTicketModel = model("SupportTicket", SupportTicketSchema);
export const ConsentRecordModel = model("ConsentRecord", ConsentRecordSchema);
export const PrivacyRequestModel = model("PrivacyRequest", PrivacyRequestSchema);
export const NotificationDeliveryModel = model("NotificationDelivery", NotificationDeliverySchema);
