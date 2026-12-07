/**
 * Test harness: a real Express app and a real local MongoDB database that is dropped first.
 * Refuses to run against anything but a local *_test database, so Atlas can never be touched.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/orbitly_test";
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[\w-]*_test(\?|$)/.test(TEST_URI)) {
  throw new Error(`Refusing to run tests against ${TEST_URI}: use a local *_test database.`);
}
process.env.MONGODB_URI = TEST_URI;
process.env.MONGODB_FALLBACK_URI = "";
process.env.NODE_ENV = "test";
process.env.ALLOW_UNSCANNED_DOCUMENTS = "true";
process.env.ALLOW_DEMO_LOGIN = "false";
process.env.CLAMAV_HOST = "";
process.env.DOCUMENT_STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "orbitly-docs-"));
process.env.REFERENCE_DIR = mkdtempSync(path.join(tmpdir(), "orbitly-refs-"));
process.env.SMTP_HOST = "";
process.env.ADMIN_LOGIN_RATE_MAX = "1000";
process.env.MAIL_TRANSPORT = "none";
process.env.SMTP_USER = "";

export const mongoose = (await import("mongoose")).default;
const { createApp } = await import("../src/app.js");
const { ensureDefaultRoles } = await import("../src/admin/session.js");
const { ensureDefaultRequirements } = await import("../src/services/verification.js");
export const models = await import("../src/admin/models.js");
export const dbModels = await import("../src/db/models.js");
export const adminCrypto = await import("../src/admin/crypto.js");
const { hashPassword } = await import("../src/utils/crypto.js");

let server: Server | null = null;
export let baseUrl = "";

export async function startApp() {
  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 5000 });
  if (!mongoose.connection.name.endsWith("_test")) throw new Error("Not a test database");
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await ensureDefaultRoles();
  await ensureDefaultRequirements();
  server = createApp().listen(0);
  await new Promise((r) => server!.once("listening", r));
  baseUrl = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
}

export async function stopApp() {
  await new Promise((r) => server?.close(r));
  // Let fire-and-forget writes (notification delivery logs) settle before disconnecting.
  await new Promise((r) => setTimeout(r, 300));
  await mongoose.disconnect();
}

export type Res<T = any> = { status: number; body: T; headers: Headers };

export async function call<T = any>(method: string, url: string, opts: { token?: string; body?: unknown; raw?: Buffer; contentType?: string; cookie?: string; admin?: boolean } = {}): Promise<Res<T>> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.admin !== false && url.startsWith("/api/admin")) headers["X-Orbitly-Admin"] = "1";
  let body: BodyInit | undefined;
  if (opts.raw) {
    body = opts.raw;
    headers["Content-Type"] = opts.contentType || "application/octet-stream";
  } else if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(baseUrl + url, { method, headers, body });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* not json */
  }
  return { status: res.status, body: parsed as T, headers: res.headers };
}

let seq = 0;
const PASSWORD = "Correct-Horse-Battery-9";

/** Creates an active admin with MFA set up and signs them in through the real endpoints. */
export async function adminSession(roleIds: string[], name = "Admin") {
  seq += 1;
  const email = `admin${seq}-${Date.now()}@example.test`;
  const secret = adminCrypto.newTotpSecret();
  const id = `adm_test_${seq}_${Date.now()}`;
  await models.AdminUserModel.create({
    id,
    email,
    name: `${name} ${seq}`,
    roleIds,
    status: "active",
    passwordHash: await hashPassword(PASSWORD),
    mfaEnabled: true,
    mfaSecretEnc: adminCrypto.seal(secret),
    recoveryCodeHashes: [],
    lastTotpStep: 0,
    failedLogins: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const login = await call("POST", "/api/admin/auth/login", { body: { email, password: PASSWORD } });
  if (login.status !== 200) throw new Error(`admin login failed ${login.status} ${JSON.stringify(login.body)}`);
  const step = adminCrypto.currentStep() - 1;
  const verify = await call("POST", "/api/admin/auth/mfa/verify", { body: { mfaToken: login.body.mfaToken, code: adminCrypto.totpAt(secret, step) } });
  if (verify.status !== 200) throw new Error(`mfa failed ${verify.status} ${JSON.stringify(verify.body)}`);
  const cookie = (verify.headers.get("set-cookie") || "").split(";")[0];
  let nextStep = step + 1;
  return {
    id,
    email,
    secret,
    token: verify.body.accessToken as string,
    cookie,
    /** Confirms with a fresh (never used) authenticator code. */
    async stepUp() {
      const r = await call("POST", "/api/admin/auth/step-up", { token: this.token, body: { code: adminCrypto.totpAt(secret, nextStep++) } });
      if (r.status !== 200) throw new Error(`step-up failed ${r.status} ${JSON.stringify(r.body)}`);
    },
  };
}

export type TestAdmin = Awaited<ReturnType<typeof adminSession>>;

/** Registers a real user through the public API and completes onboarding. */
export async function registerUser(role: "brand" | "creator", opts: { onboard?: boolean; city?: string; company?: string } = {}) {
  seq += 1;
  const email = `${role}${seq}-${Date.now()}@example.test`;
  const reg = await call("POST", "/api/auth/register", { body: { name: `Test ${role} ${seq}`, email, password: PASSWORD, role } });
  if (reg.status >= 300) throw new Error(`register failed ${reg.status} ${JSON.stringify(reg.body)}`);
  const token = reg.body.token as string;
  const userId = reg.body.user.id as string;
  if (opts.onboard !== false) {
    const profile: Record<string, unknown> = { city: opts.city || "Hyderabad" };
    if (role === "brand") profile.company = opts.company ?? "Acme Foods";
    const done = await call("POST", "/api/onboarding/complete", { token, body: { role, profile } });
    if (done.status >= 300) throw new Error(`onboarding failed ${done.status} ${JSON.stringify(done.body)}`);
  }
  return { userId, email, token };
}

/** Marks the user's email verified directly (OTP delivery is out of scope for these tests). */
export async function verifyEmail(userId: string) {
  await dbModels.UserModel.updateOne({ id: userId }, { $set: { emailVerified: true } });
  const { refreshVerificationFlags } = await import("../src/services/verification.js");
  await refreshVerificationFlags(userId);
}

export const PNG_1x1 = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
  "hex",
);
