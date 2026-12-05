/**
 * Verification requirements per role (configurable in the admin panel) and their
 * evaluation against real records: email/phone flags, reviewed documents, connected
 * social accounts and profile fields. Nothing here is simulated.
 */
import { UserModel, lean } from "../db/models.js";
import type { User } from "../db/types.js";
import { ApplicationModel, UserDocumentModel, VerificationRequirementModel } from "../admin/models.js";

export const DOCUMENT_TYPES = {
  profile_photo: "Profile photograph",
  identity: "Identity document",
  selfie: "Selfie verification",
  age_proof: "Age verification",
  pan: "PAN card",
  payout_account: "Payout account proof",
  business_registration: "Business registration certificate",
  gst: "GST registration",
  business_pan: "Business PAN",
  address_proof: "Business address proof",
  authorization_letter: "Authorization letter",
  representative_id: "Authorized representative ID",
  other: "Additional supporting document",
} as const;

export type DocumentType = keyof typeof DOCUMENT_TYPES;

export function isDocumentType(value: string): value is DocumentType {
  return value in DOCUMENT_TYPES;
}

export type Requirement = {
  key: string;
  role: "brand" | "creator";
  label: string;
  description?: string;
  kind: "document" | "email" | "phone" | "social" | "profile_field";
  documentType?: DocumentType;
  profileField?: string;
  mandatory: boolean;
  businessTypes?: string[];
  overridable: boolean;
  highRisk: boolean;
  validityDays: number;
  active: boolean;
  order: number;
};

/** Defaults, inserted once. Only what platform operations need is mandatory. */
export const DEFAULT_REQUIREMENTS: Requirement[] = [
  { key: "creator.email", role: "creator", label: "Email verified", kind: "email", mandatory: true, overridable: false, highRisk: false, validityDays: 0, active: true, order: 1 },
  { key: "creator.profile_photo", role: "creator", label: "Profile photograph", kind: "document", documentType: "profile_photo", mandatory: true, overridable: true, highRisk: false, validityDays: 0, active: true, order: 2 },
  { key: "creator.social_connected", role: "creator", label: "Social account connected", description: "At least one Instagram or YouTube account synced through the app.", kind: "social", mandatory: true, overridable: true, highRisk: false, validityDays: 0, active: true, order: 3 },
  { key: "creator.identity", role: "creator", label: "Identity document", description: "Government ID reviewed by a verification officer. Do not request Aadhaar numbers.", kind: "document", documentType: "identity", mandatory: false, overridable: true, highRisk: true, validityDays: 0, active: true, order: 4 },
  { key: "creator.phone", role: "creator", label: "Phone verified", kind: "phone", mandatory: false, overridable: true, highRisk: false, validityDays: 0, active: true, order: 5 },
  { key: "creator.pan", role: "creator", label: "PAN (for payouts / TDS)", kind: "document", documentType: "pan", mandatory: false, overridable: true, highRisk: true, validityDays: 0, active: true, order: 6 },
  { key: "creator.payout_account", role: "creator", label: "Payout account proof", kind: "document", documentType: "payout_account", mandatory: false, overridable: true, highRisk: true, validityDays: 365, active: true, order: 7 },
  { key: "brand.email", role: "brand", label: "Email verified", kind: "email", mandatory: true, overridable: false, highRisk: false, validityDays: 0, active: true, order: 1 },
  { key: "brand.company_name", role: "brand", label: "Registered business or brand name", kind: "profile_field", profileField: "company", mandatory: true, overridable: true, highRisk: false, validityDays: 0, active: true, order: 2 },
  { key: "brand.business_registration", role: "brand", label: "Business registration certificate", kind: "document", documentType: "business_registration", mandatory: true, overridable: true, highRisk: true, validityDays: 0, active: true, order: 3 },
  { key: "brand.gst", role: "brand", label: "GST registration (if registered)", kind: "document", documentType: "gst", mandatory: false, overridable: true, highRisk: false, validityDays: 0, active: true, order: 4 },
  { key: "brand.representative", role: "brand", label: "Authorized representative ID", kind: "document", documentType: "representative_id", mandatory: false, overridable: true, highRisk: true, validityDays: 0, active: true, order: 5 },
  { key: "brand.address", role: "brand", label: "Business address proof", kind: "document", documentType: "address_proof", mandatory: false, overridable: true, highRisk: false, validityDays: 365, active: true, order: 6 },
];

export async function ensureDefaultRequirements() {
  for (const req of DEFAULT_REQUIREMENTS) {
    await VerificationRequirementModel.updateOne({ key: req.key }, { $setOnInsert: req }, { upsert: true });
  }
}

export async function listRequirements(role?: "brand" | "creator") {
  const docs = await VerificationRequirementModel.find(role ? { role } : {}).sort({ role: 1, order: 1 }).lean();
  return docs.map((d) => lean<Requirement>(d));
}

export type DocumentRecord = {
  id: string;
  userId: string;
  type: string;
  version: number;
  status: string;
  rev: number;
  mimeType?: string;
  size?: number;
  scanStatus: string;
  uploadedAt: string;
  expiresAt?: string;
  reviewerId?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  supersededBy?: string;
  deletedAt?: string;
  storageKey: string;
  history?: unknown[];
};

/** The current (latest, not superseded, not deleted) document of each type. */
export async function currentDocuments(userId: string) {
  const docs = (await UserDocumentModel.find({ userId, deletedAt: { $exists: false } }).sort({ version: -1 }).lean()).map((d) =>
    lean<DocumentRecord>(d),
  );
  const byType = new Map<string, DocumentRecord>();
  for (const doc of docs) if (!doc.supersededBy && !byType.has(doc.type)) byType.set(doc.type, doc);
  return byType;
}

type SocialEntry = { platform?: string; handle?: string; syncedAt?: string; connectedAt?: string; accessToken?: string };

export function socialAccountsOf(user: Pick<User, "profile">) {
  const social = (user.profile?.social || {}) as Record<string, SocialEntry>;
  return Object.values(social).filter((a): a is SocialEntry => Boolean(a && typeof a === "object" && a.platform));
}

function profileFieldValue(user: Pick<User, "profile">, field: string) {
  const profile = (user.profile || {}) as Record<string, unknown>;
  const direct = profile[field];
  if (typeof direct === "string" && direct.trim()) return direct.trim();
  const fields = (profile.fields || {}) as Record<string, string>;
  for (const [key, value] of Object.entries(fields)) {
    if (key.toLowerCase().endsWith(`:${field.toLowerCase()}`) && String(value || "").trim()) return String(value).trim();
  }
  if (field === "company") {
    const brand = profile.brandName;
    if (typeof brand === "string" && brand.trim()) return brand.trim();
  }
  return "";
}

export type RequirementResult = Requirement & {
  satisfied: boolean;
  state: "met" | "missing" | "pending_review" | "rejected" | "expired" | "not_applicable" | "overridden";
  detail?: string;
  documentId?: string;
};

export async function evaluateRequirements(
  user: User,
  docs?: Map<string, DocumentRecord>,
  overriddenKeys: string[] = [],
): Promise<RequirementResult[]> {
  const raw = await evaluateRaw(user, docs);
  const overridden = new Set(overriddenKeys);
  return raw.map((r) => (!r.satisfied && overridden.has(r.key) ? { ...r, satisfied: true, state: "overridden" as const } : r));
}

async function evaluateRaw(user: User, docs?: Map<string, DocumentRecord>): Promise<RequirementResult[]> {
  const requirements = (await listRequirements(user.role)).filter((r) => r.active);
  const current = docs || (await currentDocuments(user.id));
  const businessType = profileFieldValue(user, "businessType").toLowerCase();
  const now = Date.now();

  return requirements.map((req): RequirementResult => {
    if (req.businessTypes?.length && businessType && !req.businessTypes.map((b) => b.toLowerCase()).includes(businessType)) {
      return { ...req, satisfied: true, state: "not_applicable" };
    }
    switch (req.kind) {
      case "email":
        return { ...req, satisfied: Boolean(user.emailVerified), state: user.emailVerified ? "met" : "missing" };
      case "phone":
        return { ...req, satisfied: Boolean(user.phoneVerified), state: user.phoneVerified ? "met" : "missing" };
      case "social": {
        const accounts = socialAccountsOf(user);
        const synced = accounts.filter((a) => a.syncedAt || a.connectedAt);
        return {
          ...req,
          satisfied: synced.length > 0,
          state: synced.length ? "met" : "missing",
          detail: synced.length ? synced.map((a) => `${a.platform} ${a.handle || ""}`.trim()).join(", ") : undefined,
        };
      }
      case "profile_field": {
        const value = profileFieldValue(user, req.profileField || "");
        return { ...req, satisfied: Boolean(value), state: value ? "met" : "missing", detail: value || undefined };
      }
      case "document": {
        const doc = req.documentType ? current.get(req.documentType) : undefined;
        if (!doc) return { ...req, satisfied: false, state: "missing" };
        const expired = doc.expiresAt && new Date(doc.expiresAt).getTime() < now;
        if (doc.status === "verified" && !expired) return { ...req, satisfied: true, state: "met", documentId: doc.id };
        if (doc.status === "verified" && expired) return { ...req, satisfied: false, state: "expired", documentId: doc.id };
        if (["rejected", "replacement_required", "revoked"].includes(doc.status)) {
          return { ...req, satisfied: false, state: "rejected", documentId: doc.id, detail: doc.rejectionReason };
        }
        if (doc.status === "expired") return { ...req, satisfied: false, state: "expired", documentId: doc.id };
        return { ...req, satisfied: false, state: "pending_review", documentId: doc.id };
      }
    }
  });
}

export function unmetMandatory(results: RequirementResult[]) {
  return results.filter((r) => r.mandatory && !r.satisfied);
}

/** Document states that don't hide a grandfathered account: not sent yet, or sent and awaiting review. */
const GRACE_STATES = new Set(["missing", "pending_review", "uploaded", "under_review"]);

/**
 * Whether the account meets its mandatory requirements. Accounts that kept access at the
 * cut-over (grandfathered) aren't hidden for documents they haven't uploaded yet or that await review — they're
 * still asked for them — but a rejected, expired or revoked document counts like for everyone.
 */
export function requirementsMetFor(results: RequirementResult[], grandfathered?: boolean) {
  return unmetMandatory(results).filter((r) => !(grandfathered && r.kind === "document" && GRACE_STATES.has(r.state))).length === 0;
}

/** Re-derives requirementsMet / identityVerified on the user after any verification change. */
export async function refreshVerificationFlags(userId: string) {
  const user = lean<User | null>(await UserModel.findOne({ id: userId }).lean());
  if (!user) return null;
  const docs = await currentDocuments(userId);
  const results = await evaluateRequirements(user, docs, await overriddenKeysFor(userId));
  const identity = docs.get("identity");
  const identityVerified = Boolean(
    identity && identity.status === "verified" && (!identity.expiresAt || new Date(identity.expiresAt).getTime() > Date.now()),
  );
  const requirementsMet = requirementsMetFor(results, user.grandfathered);
  await UserModel.updateOne({ id: userId }, { $set: { requirementsMet, identityVerified } });
  return { requirementsMet, identityVerified, results };
}

/** Requirement keys an admin overrode (with reason, audited) on the user's application. */
export async function overriddenKeysFor(userId: string) {
  const app = (await ApplicationModel.findOne({ userId }, { overrides: 1 }).lean()) as { overrides?: { requirementKeys?: string[] }[] } | null;
  return (app?.overrides || []).flatMap((o) => o.requirementKeys || []);
}
