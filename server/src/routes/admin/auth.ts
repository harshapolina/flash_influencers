/** Admin sign-in: password → TOTP (mandatory) → session. No public admin registration. */
import { Router } from "express";
import { z } from "zod";
import { lean } from "../../db/models.js";
import { hashPassword, verifyPassword } from "../../utils/crypto.js";
import { AdminSessionModel, AdminUserModel } from "../../admin/models.js";
import { audit } from "../../admin/audit.js";
import { hashToken, newTotpSecret, otpauthUri, passwordProblem, randomToken, seal, unseal, verifyTotp } from "../../admin/crypto.js";
import { route } from "../../admin/http.js";
import {
  REFRESH_COOKIE,
  type AdminRequest,
  type AdminSession,
  type AdminUser,
  actorOf,
  clearRefreshCookie,
  createSession,
  permissionsOf,
  publicAdmin,
  requireAdmin,
  revokeSessions,
  rolesFor,
  rotateSession,
  scopeOf,
  setRefreshCookie,
  isAppShell,
  signMfaToken,
  verifyMfaToken,
} from "../../admin/session.js";
import { parseCookies, rateLimit } from "../../middleware/security.js";
import { HttpError } from "../../services/txn.js";
import { sendMail } from "../../services/mail.js";

export const adminAuthRouter = Router();

const MAX_FAILED = 5;
/** Compared against when the email is unknown, so response time doesn't reveal which admins exist. */
const DUMMY_HASH = hashPassword("orbitly-timing-equaliser");
const LOCK_MS = 15 * 60_000;
// Per-IP ceiling on top of the per-account lockout. ADMIN_LOGIN_RATE_MAX only exists so the
// test suite (many sign-ins from one IP) can raise it; production keeps the default.
const loginLimiter = rateLimit({ name: "admin-login", windowMs: 15 * 60_000, max: Number(process.env.ADMIN_LOGIN_RATE_MAX) || 20 });
const mfaLimiter = rateLimit({ name: "admin-mfa", windowMs: 15 * 60_000, max: 30 });

/** CSRF guard for cookie-authenticated endpoints: browsers can't add this header cross-site without CORS approval. */
function requireAdminHeader(req: AdminRequest) {
  if (req.headers["x-orbitly-admin"] !== "1") throw new HttpError(403, "Missing admin request header");
}

/** Browsers send the refresh token as a cookie; the app shell sends it in the body. */
function refreshTokenOf(req: AdminRequest): string | undefined {
  const cookie = parseCookies(req)[REFRESH_COOKIE];
  if (cookie) return cookie;
  if (!isAppShell(req)) return undefined;
  const token = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
  return typeof token === "string" && token.length <= 200 ? token : undefined;
}

async function findAdmin(filter: Record<string, unknown>) {
  return lean<AdminUser | null>(await AdminUserModel.findOne(filter).lean());
}

async function recordFailure(admin: AdminUser | null, email: string, req: AdminRequest, why: string) {
  if (admin) {
    const failed = admin.failedLogins + 1;
    await AdminUserModel.updateOne(
      { id: admin.id },
      { $set: { failedLogins: failed, ...(failed >= MAX_FAILED ? { lockedUntil: new Date(Date.now() + LOCK_MS).toISOString(), failedLogins: 0 } : {}) } },
    );
  }
  await audit({ actor: { type: "system" }, action: "auth.login_failed", category: "auth", targetType: "admin", targetId: admin?.id, result: "failure", meta: { email: email.slice(0, 80), why }, req });
}

function isLocked(admin: AdminUser) {
  return Boolean(admin.lockedUntil && new Date(admin.lockedUntil).getTime() > Date.now());
}

adminAuthRouter.post(
  "/login",
  loginLimiter,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) }).parse(req.body);
    const email = body.email.toLowerCase().trim();
    const admin = await findAdmin({ email });
    const generic = new HttpError(401, "Email or password is incorrect.");
    if (!admin || !admin.passwordHash) {
      await verifyPassword(body.password, await DUMMY_HASH);
      await recordFailure(admin, email, req, "unknown or no password");
      throw generic;
    }
    if (isLocked(admin)) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
    if (admin.status !== "active") {
      await recordFailure(admin, email, req, `status ${admin.status}`);
      throw generic;
    }
    if (!(await verifyPassword(body.password, admin.passwordHash))) {
      await recordFailure(admin, email, req, "bad password");
      throw generic;
    }
    await AdminUserModel.updateOne({ id: admin.id }, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } });
    res.json({ mfaToken: await signMfaToken(admin.id), mfaSetupRequired: !admin.mfaEnabled });
  }),
);

adminAuthRouter.post(
  "/mfa/setup",
  mfaLimiter,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ mfaToken: z.string() }).parse(req.body);
    const adminId = await verifyMfaToken(body.mfaToken).catch(() => {
      throw new HttpError(401, "Sign in again.");
    });
    const admin = await findAdmin({ id: adminId, status: "active" });
    if (!admin) throw new HttpError(401, "Sign in again.");
    if (admin.mfaEnabled) throw new HttpError(409, "Two-factor authentication is already set up.");
    const secret = newTotpSecret();
    await AdminUserModel.updateOne({ id: admin.id }, { $set: { mfaSecretEnc: seal(secret) } });
    res.json({ otpauthUri: otpauthUri(secret, admin.email), secret });
  }),
);

async function completeSignIn(admin: AdminUser, req: AdminRequest, res: import("express").Response, extra: Record<string, unknown> = {}) {
  const { session, refresh, accessToken, newDevice } = await createSession(admin, req);
  await AdminUserModel.updateOne({ id: admin.id }, { $set: { lastLoginAt: new Date().toISOString() } });
  await audit({ actor: { type: "admin", id: admin.id, roles: admin.roleIds, sessionId: session.id }, action: "auth.login", category: "auth", targetType: "admin", targetId: admin.id, req });
  if (newDevice) {
    void sendMail(admin.email, "New sign-in to Orbitly Admin", `Your admin account signed in from a new device or network (${session.userAgent || "unknown device"}). If this wasn't you, contact a super admin immediately.`);
  }
  setRefreshCookie(res, refresh);
  const roles = await rolesFor(admin.roleIds);
  res.json({ accessToken, admin: publicAdmin(admin), permissions: [...permissionsOf(roles)], scope: scopeOf(roles), newDevice, ...(isAppShell(req) ? { refreshToken: refresh } : {}), ...extra });
}

adminAuthRouter.post(
  "/mfa/verify",
  mfaLimiter,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ mfaToken: z.string(), code: z.string().regex(/^\d{6}$/) }).parse(req.body);
    const adminId = await verifyMfaToken(body.mfaToken).catch(() => {
      throw new HttpError(401, "Sign in again.");
    });
    const admin = await findAdmin({ id: adminId, status: "active" });
    if (!admin || !admin.mfaSecretEnc) throw new HttpError(401, "Sign in again.");
    if (isLocked(admin)) throw new HttpError(429, "Too many attempts. Try again in 15 minutes.");
    const step = verifyTotp(unseal(admin.mfaSecretEnc), body.code);
    if (step === null || step <= admin.lastTotpStep) {
      await recordFailure(admin, admin.email, req, "bad mfa code");
      throw new HttpError(401, "That code isn't valid. Codes change every 30 seconds.");
    }
    const firstTime = !admin.mfaEnabled;
    let recoveryCodes: string[] | undefined;
    const set: Record<string, unknown> = { lastTotpStep: step, failedLogins: 0, mfaEnabled: true };
    if (firstTime) {
      recoveryCodes = Array.from({ length: 8 }, () => randomToken(6));
      set.recoveryCodeHashes = recoveryCodes.map(hashToken);
    }
    // Conditional on lastTotpStep so two parallel requests can't both use one code.
    const res1 = await AdminUserModel.updateOne({ id: admin.id, lastTotpStep: admin.lastTotpStep }, { $set: set });
    if (res1.modifiedCount !== 1) throw new HttpError(401, "That code was already used.");
    if (firstTime) await audit({ actor: { type: "admin", id: admin.id, roles: admin.roleIds }, action: "auth.mfa_enrolled", category: "security", targetType: "admin", targetId: admin.id, req });
    await completeSignIn({ ...admin, mfaEnabled: true }, req, res, recoveryCodes ? { recoveryCodes } : {});
  }),
);

adminAuthRouter.post(
  "/mfa/recover",
  mfaLimiter,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ mfaToken: z.string(), recoveryCode: z.string().min(6).max(40) }).parse(req.body);
    const adminId = await verifyMfaToken(body.mfaToken).catch(() => {
      throw new HttpError(401, "Sign in again.");
    });
    const admin = await findAdmin({ id: adminId, status: "active", mfaEnabled: true });
    if (!admin) throw new HttpError(401, "Sign in again.");
    const hash = hashToken(body.recoveryCode.trim());
    const used = await AdminUserModel.updateOne({ id: admin.id, recoveryCodeHashes: hash }, { $pull: { recoveryCodeHashes: hash } });
    if (used.modifiedCount !== 1) {
      await recordFailure(admin, admin.email, req, "bad recovery code");
      throw new HttpError(401, "That recovery code isn't valid.");
    }
    await audit({ actor: { type: "admin", id: admin.id, roles: admin.roleIds }, action: "auth.recovery_code_used", category: "security", targetType: "admin", targetId: admin.id, req });
    await completeSignIn(admin, req, res, { recoveryCodesLeft: admin.recoveryCodeHashes.length - 1 });
  }),
);

adminAuthRouter.post(
  "/refresh",
  route<AdminRequest>(async (req, res) => {
    requireAdminHeader(req);
    const refresh = refreshTokenOf(req);
    if (!refresh) throw new HttpError(401, "Sign in required", "ADMIN_AUTH");
    const rotated = await rotateSession(refresh, req);
    if (!rotated) {
      clearRefreshCookie(res);
      throw new HttpError(401, "Session ended. Sign in again.", "ADMIN_AUTH");
    }
    setRefreshCookie(res, rotated.refresh);
    const roles = await rolesFor(rotated.admin.roleIds);
    res.json({ accessToken: rotated.accessToken, admin: publicAdmin(rotated.admin), permissions: [...permissionsOf(roles)], scope: scopeOf(roles), ...(isAppShell(req) ? { refreshToken: rotated.refresh } : {}) });
  }),
);

adminAuthRouter.post(
  "/logout",
  route<AdminRequest>(async (req, res) => {
    requireAdminHeader(req);
    const refresh = refreshTokenOf(req);
    if (refresh) {
      const session = lean<AdminSession | null>(await AdminSessionModel.findOne({ refreshHash: hashToken(refresh) }).lean());
      if (session && !session.revokedAt) {
        await AdminSessionModel.updateOne({ id: session.id }, { $set: { revokedAt: new Date().toISOString(), revokeReason: "logout" } });
        await audit({ actor: { type: "admin", id: session.adminId, roles: [], sessionId: session.id }, action: "auth.logout", category: "auth", targetType: "admin", targetId: session.adminId, req });
      }
    }
    clearRefreshCookie(res);
    res.json({ ok: true });
  }),
);

/** Look up an invitation before accepting it (token in the body, not the URL). */
adminAuthRouter.post(
  "/invite/inspect",
  loginLimiter,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ token: z.string().min(20).max(200) }).parse(req.body);
    const admin = await findAdmin({ inviteTokenHash: hashToken(body.token) });
    if (!admin || !admin.inviteExpiresAt || new Date(admin.inviteExpiresAt).getTime() < Date.now()) {
      throw new HttpError(410, "This invitation is invalid or has expired. Ask a super admin for a new one.");
    }
    res.json({ email: admin.email, name: admin.name, reset: admin.status === "active" });
  }),
);

/** Accepting the emailed link proves the email address; sets the password. MFA is enrolled at first sign-in. */
adminAuthRouter.post(
  "/invite/accept",
  loginLimiter,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ token: z.string().min(20).max(200), password: z.string().min(1).max(200) }).parse(req.body);
    const admin = await findAdmin({ inviteTokenHash: hashToken(body.token) });
    if (!admin || !admin.inviteExpiresAt || new Date(admin.inviteExpiresAt).getTime() < Date.now()) {
      throw new HttpError(410, "This invitation is invalid or has expired.");
    }
    if (admin.status === "revoked" || admin.status === "suspended") throw new HttpError(403, "This administrator account is not active.");
    const problem = passwordProblem(body.password, admin.email);
    if (problem) throw new HttpError(400, problem);
    const now = new Date().toISOString();
    const updated = await AdminUserModel.updateOne(
      { id: admin.id, inviteTokenHash: admin.inviteTokenHash },
      {
        $set: { passwordHash: await hashPassword(body.password), passwordChangedAt: now, status: "active", emailVerified: true, updatedAt: now },
        $unset: { inviteTokenHash: 1, inviteExpiresAt: 1 },
      },
    );
    if (updated.modifiedCount !== 1) throw new HttpError(409, "This invitation was already used.");
    await revokeSessions(admin.id, "password set from invitation");
    await audit({ actor: { type: "admin", id: admin.id, roles: admin.roleIds }, action: admin.status === "invited" ? "admin.invite_accepted" : "admin.credentials_reset", category: "admin", targetType: "admin", targetId: admin.id, req });
    res.json({ ok: true, email: admin.email });
  }),
);

adminAuthRouter.use(requireAdmin);

adminAuthRouter.get(
  "/me",
  route<AdminRequest>(async (req, res) => {
    const admin = await findAdmin({ id: req.admin!.id });
    res.json({
      admin: publicAdmin(admin!),
      permissions: [...req.admin!.permissions],
      scope: req.admin!.scope,
      session: { id: req.admin!.sessionId, expiresAt: req.admin!.session.expiresAt, stepUpAt: req.admin!.session.stepUpAt },
      recoveryCodesLeft: admin!.recoveryCodeHashes.length,
    });
  }),
);

adminAuthRouter.post(
  "/step-up",
  mfaLimiter,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(req.body);
    const admin = await findAdmin({ id: req.admin!.id });
    if (!admin?.mfaSecretEnc) throw new HttpError(401, "Sign in again.");
    const step = verifyTotp(unseal(admin.mfaSecretEnc), body.code);
    if (step === null || step <= admin.lastTotpStep) {
      await audit({ actor: actorOf(req), action: "auth.step_up_failed", category: "security", result: "failure", req });
      throw new HttpError(401, "That code isn't valid.");
    }
    const ok = await AdminUserModel.updateOne({ id: admin.id, lastTotpStep: admin.lastTotpStep }, { $set: { lastTotpStep: step } });
    if (ok.modifiedCount !== 1) throw new HttpError(401, "That code was already used.");
    const at = new Date().toISOString();
    await AdminSessionModel.updateOne({ id: req.admin!.sessionId }, { $set: { stepUpAt: at } });
    await audit({ actor: actorOf(req), action: "auth.step_up", category: "auth", req });
    res.json({ stepUpAt: at, validForSeconds: 300 });
  }),
);

adminAuthRouter.get(
  "/sessions",
  route<AdminRequest>(async (req, res) => {
    const sessions = (await AdminSessionModel.find({ adminId: req.admin!.id }).sort({ createdAt: -1 }).limit(50).lean()).map((s) => lean<AdminSession>(s));
    res.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        current: s.id === req.admin!.sessionId,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
        expiresAt: s.expiresAt,
        revokedAt: s.revokedAt,
        revokeReason: s.revokeReason,
        ip: s.ip,
        userAgent: s.userAgent,
        active: !s.revokedAt && new Date(s.expiresAt).getTime() > Date.now(),
      })),
    });
  }),
);

adminAuthRouter.post(
  "/sessions/:id/revoke",
  route<AdminRequest>(async (req, res) => {
    const result = await AdminSessionModel.updateOne(
      { id: req.params.id, adminId: req.admin!.id, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date().toISOString(), revokeReason: "revoked by owner" } },
    );
    if (result.modifiedCount !== 1) throw new HttpError(404, "Session not found");
    await audit({ actor: actorOf(req), action: "auth.session_revoked", category: "auth", targetType: "session", targetId: req.params.id, req });
    res.json({ ok: true });
  }),
);

adminAuthRouter.post(
  "/sessions/revoke-all",
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ keepCurrent: z.boolean().default(true) }).parse(req.body ?? {});
    await revokeSessions(req.admin!.id, "sign out everywhere", body.keepCurrent ? req.admin!.sessionId : undefined);
    await audit({ actor: actorOf(req), action: "auth.sessions_revoked_all", category: "auth", req });
    if (!body.keepCurrent) clearRefreshCookie(res);
    res.json({ ok: true });
  }),
);

adminAuthRouter.post(
  "/password",
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(1).max(200) }).parse(req.body);
    const admin = await findAdmin({ id: req.admin!.id });
    if (!admin || !(await verifyPassword(body.currentPassword, admin.passwordHash))) throw new HttpError(400, "Current password is incorrect.");
    const problem = passwordProblem(body.newPassword, admin.email);
    if (problem) throw new HttpError(400, problem);
    await AdminUserModel.updateOne({ id: admin.id }, { $set: { passwordHash: await hashPassword(body.newPassword), passwordChangedAt: new Date().toISOString() } });
    await revokeSessions(admin.id, "password changed", req.admin!.sessionId);
    await audit({ actor: actorOf(req), action: "auth.password_changed", category: "security", targetType: "admin", targetId: admin.id, req });
    res.json({ ok: true });
  }),
);
