/**
 * Append-only audit trail. Each record gets a gap-free sequence number and an HMAC over
 * its contents, so edits (MAC mismatch) and deletions (sequence gaps) are detectable by
 * verifyAuditChain(). The model itself refuses update/delete operations.
 */
import { nanoid } from "nanoid";
import type { Request } from "express";
import { auditMac, safeEqualHex } from "./crypto.js";
import { AuditLogModel, CounterModel } from "./models.js";
import { lean } from "../db/models.js";

export type AuditActor =
  | { type: "admin"; id: string; roles: string[]; sessionId?: string }
  | { type: "user"; id: string; roles?: string[] }
  | { type: "system"; id?: string };

export type AuditInput = {
  /** Pre-generated id, when the caller already referenced it (e.g. in a history entry). */
  id?: string;
  actor: AuditActor;
  action: string;
  category:
    | "application"
    | "account"
    | "document"
    | "waitlist"
    | "admin"
    | "auth"
    | "security"
    | "export"
    | "settings"
    | "finance"
    | "privacy"
    | "support"
    | "user";
  targetType?: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  result?: "success" | "failure" | "denied";
  meta?: Record<string, unknown>;
  req?: Request;
};

export type AuditRecord = {
  id: string;
  seq: number;
  at: string;
  actorType: "admin" | "user" | "system";
  actorId?: string;
  actorRoles?: string[];
  action: string;
  category: string;
  targetType?: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  requestId?: string;
  sessionId?: string;
  ip?: string;
  userAgent?: string;
  result: string;
  meta?: unknown;
  mac: string;
};

const SECRET_KEY = /pass(word)?|token|secret|otp|code|hash|mfa|recovery|accessToken|cvv|card|iban|account_?number/i;

/** Drops secret-looking keys anywhere in a value before it is written to the audit log. */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || depth > 6) return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY.test(key)) continue;
      out[key] = redact(v, depth + 1);
    }
    return out;
  }
  if (typeof value === "string" && value.length > 500) return `${value.slice(0, 500)}…`;
  return value;
}

/** Stable JSON (sorted keys) so the MAC is reproducible. */
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(",")}}`;
}

function macOf(record: Omit<AuditRecord, "mac">) {
  return auditMac(canonical(record));
}

async function nextSeq() {
  const doc = await CounterModel.findOneAndUpdate(
    { key: "audit" },
    { $inc: { value: 1 } },
    { upsert: true, new: true },
  ).lean();
  return (doc as { value: number }).value;
}

export function newAuditId() {
  return `aud_${nanoid(14)}`;
}

export function requestMeta(req?: Request) {
  if (!req) return {};
  return {
    requestId: (req as Request & { requestId?: string }).requestId,
    ip: req.ip,
    userAgent: String(req.headers["user-agent"] || "").slice(0, 200),
  };
}

export async function audit(input: AuditInput): Promise<string> {
  const seq = await nextSeq();
  const base: Omit<AuditRecord, "mac"> = {
    id: input.id || newAuditId(),
    seq,
    at: new Date().toISOString(),
    actorType: input.actor.type,
    actorId: input.actor.id,
    actorRoles: "roles" in input.actor ? input.actor.roles : undefined,
    action: input.action,
    category: input.category,
    targetType: input.targetType,
    targetId: input.targetId,
    before: redact(input.before),
    after: redact(input.after),
    reason: input.reason,
    sessionId: input.actor.type === "admin" ? input.actor.sessionId : undefined,
    result: input.result || "success",
    meta: input.meta ? redact(input.meta) : undefined,
    ...requestMeta(input.req),
  };
  // Mongo drops undefined fields; strip them now so the MAC matches what is stored.
  const record = JSON.parse(JSON.stringify(base)) as Omit<AuditRecord, "mac">;
  await AuditLogModel.create({ ...record, mac: macOf(record) });
  return record.id;
}

/** Re-computes MACs and checks sequence continuity over a range. */
export async function verifyAuditChain(limit = 5000) {
  const docs = (await AuditLogModel.find().sort({ seq: 1 }).limit(limit).lean()).map((d) => lean<AuditRecord>(d));
  const problems: { seq: number; problem: string }[] = [];
  let expected = docs[0]?.seq ?? 1;
  for (const doc of docs) {
    if (doc.seq !== expected) problems.push({ seq: expected, problem: `missing records ${expected}..${doc.seq - 1}` });
    expected = doc.seq + 1;
    const { mac, ...rest } = doc;
    if (!safeEqualHex(mac, macOf(rest))) problems.push({ seq: doc.seq, problem: "record contents do not match its seal" });
  }
  const counter = (await CounterModel.findOne({ key: "audit" }).lean()) as { value?: number } | null;
  const lastSeq = docs.length ? docs[docs.length - 1].seq : 0;
  if (docs.length < limit && counter?.value && counter.value > lastSeq) {
    problems.push({ seq: lastSeq + 1, problem: `records after ${lastSeq} are missing (counter at ${counter.value})` });
  }
  return { checked: docs.length, ok: problems.length === 0, problems };
}
