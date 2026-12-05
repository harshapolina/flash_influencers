/**
 * Admin sessions: a 10-minute access token (Bearer, kept in memory by the admin app) plus
 * a rotating refresh token in an HttpOnly, SameSite=Strict cookie. Every request reloads
 * the session and the admin, so revocation and suspension take effect immediately.
 */
import { nanoid } from "nanoid";
import type { NextFunction, Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import { config } from "../config.js";
import { lean } from "../db/models.js";
import { AdminRoleModel, AdminSessionModel, AdminUserModel } from "./models.js";
import { hashToken, randomToken } from "./crypto.js";
import { DEFAULT_ROLES, type Permission, isPermission } from "./permissions.js";
import { audit } from "./audit.js";

export const ACCESS_TTL_SECONDS = 10 * 60;
export const SESSION_ABSOLUTE_MS = 12 * 3600_000;
export const SESSION_IDLE_MS = 30 * 60_000;
export const STEP_UP_WINDOW_MS = 5 * 60_000;
export const REFRESH_COOKIE = "orbitly_admin_rt";

const accessKey = () => new TextEncoder().encode(`${config.adminSecret}:access`);
const mfaKey = () => new TextEncoder().encode(`${config.adminSecret}:mfa`);

export type AdminUser = {
  id: string;
  email: string;
  name: string;
  roleIds: string[];
  status: "invited" | "active" | "suspended" | "revoked";
  emailVerified: boolean;
  passwordHash: string;
  mfaSecretEnc?: string;
  mfaEnabled: boolean;
  lastTotpStep: number;
  recoveryCodeHashes: string[];
  failedLogins: number;
  lockedUntil?: string;
  lastLoginAt?: string;
  inviteTokenHash?: string;
  inviteExpiresAt?: string;
  invitedBy?: string;
  createdAt: string;
  updatedAt: string;
};

export type AdminSession = {
  id: string;
  adminId: string;
  refreshHash: string;
  previousRefreshHashes: string[];
  createdAt: string;
  lastSeenAt?: string;
  expiresAt: string;
  revokedAt?: string;
  revokeReason?: string;
  ip?: string;
  userAgent?: string;
  mfaVerifiedAt?: string;
  stepUpAt?: string;
};

export type AdminRole = { id: string; name: string; description?: string; permissions: string[]; scope: "all" | "assigned"; system: boolean };

export type AdminContext = {
  id: string;
  email: string;
  name: string;
  roleIds: string[];
  permissions: Set<Permission>;
  /** "assigned" when every role the admin has is reviewer-scoped. */
  scope: "all" | "assigned";
  sessionId: string;
  session: AdminSession;
};

export type AdminRequest = Request & { admin?: AdminContext; requestId?: string };

export function publicAdmin(admin: AdminUser) {
  return {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    roleIds: admin.roleIds,
    status: admin.status,
    mfaEnabled: admin.mfaEnabled,
    lastLoginAt: admin.lastLoginAt,
    createdAt: admin.createdAt,
    invitePending: Boolean(admin.inviteTokenHash),
  };
}

/** System roles always match the code's defaults; custom roles are left alone. */
export async function ensureDefaultRoles() {
  const now = new Date().toISOString();
  for (const role of DEFAULT_ROLES) {
    await AdminRoleModel.updateOne(
      { id: role.id },
      { $set: { name: role.name, description: role.description, permissions: role.permissions, scope: role.scope, system: true, updatedAt: now }, $setOnInsert: { createdAt: now } },
      { upsert: true },
    );
  }
}

export async function rolesFor(roleIds: string[]) {
  if (!roleIds.length) return [] as AdminRole[];
  return (await AdminRoleModel.find({ id: { $in: roleIds } }).lean()).map((r) => lean<AdminRole>(r));
}

export function permissionsOf(roles: AdminRole[]) {
  const perms = new Set<Permission>();
  for (const role of roles) for (const p of role.permissions) if (isPermission(p)) perms.add(p);
  return perms;
}

export function scopeOf(roles: AdminRole[]): "all" | "assigned" {
  return roles.length && roles.every((r) => r.scope === "assigned") ? "assigned" : "all";
}

export async function signMfaToken(adminId: string) {
  return new SignJWT({ sub: adminId, purpose: "mfa" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("5m").sign(mfaKey());
}

export async function verifyMfaToken(token: string) {
  const { payload } = await jwtVerify(token, mfaKey());
  if (payload.purpose !== "mfa" || typeof payload.sub !== "string") throw new Error("bad token");
  return payload.sub;
}

async function signAccess(adminId: string, sessionId: string) {
  return new SignJWT({ sub: adminId, sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setAudience("orbitly-admin")
    .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
    .sign(accessKey());
}

/**
 * The Android/iOS app shell can't keep a SameSite=Strict cookie for the API host, so it asks
 * for the refresh token in the response body and keeps it in its private app storage.
 * Only the app shell origins may ask; a web page on any other origin still gets the cookie only.
 */
const APP_SHELL_ORIGINS = new Set(["capacitor://localhost", "https://localhost", "http://localhost"]);
export function isAppShell(req: Request) {
  return req.headers["x-orbitly-admin-client"] === "app" && APP_SHELL_ORIGINS.has(String(req.headers.origin || ""));
}

export function setRefreshCookie(res: Response, token: string) {
  const parts = [
    `${REFRESH_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/api/admin/auth",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${Math.floor(SESSION_ABSOLUTE_MS / 1000)}`,
  ];
  if (config.isProduction) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearRefreshCookie(res: Response) {
  res.setHeader("Set-Cookie", `${REFRESH_COOKIE}=; Path=/api/admin/auth; HttpOnly; SameSite=Strict; Max-Age=0${config.isProduction ? "; Secure" : ""}`);
}

export async function createSession(admin: AdminUser, req: Request) {
  const now = new Date();
  const refresh = randomToken();
  const session: AdminSession = {
    id: `ses_${nanoid(14)}`,
    adminId: admin.id,
    refreshHash: hashToken(refresh),
    previousRefreshHashes: [],
    createdAt: now.toISOString(),
    lastSeenAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_MS).toISOString(),
    ip: req.ip,
    userAgent: String(req.headers["user-agent"] || "").slice(0, 200),
    mfaVerifiedAt: now.toISOString(),
  };
  // A device/IP this admin hasn't used in 30 days is flagged as a security event.
  const since = new Date(now.getTime() - 30 * 86400_000).toISOString();
  const seen = await AdminSessionModel.exists({ adminId: admin.id, createdAt: { $gte: since }, ip: session.ip, userAgent: session.userAgent });
  await AdminSessionModel.create(session);
  const newDevice = !seen;
  if (newDevice) {
    await audit({ actor: { type: "admin", id: admin.id, roles: admin.roleIds, sessionId: session.id }, action: "auth.new_device_login", category: "security", targetType: "admin", targetId: admin.id, meta: { ip: session.ip, userAgent: session.userAgent }, req });
  }
  return { session, refresh, accessToken: await signAccess(admin.id, session.id), newDevice };
}

/** Rotates the refresh token. Re-use of an already-rotated token revokes the whole session. */
export async function rotateSession(refresh: string, req: Request) {
  const hash = hashToken(refresh);
  const session = lean<AdminSession | null>(await AdminSessionModel.findOne({ refreshHash: hash }).lean());
  if (!session) {
    const reused = lean<AdminSession | null>(await AdminSessionModel.findOne({ previousRefreshHashes: hash }).lean());
    if (reused && !reused.revokedAt) {
      await AdminSessionModel.updateOne({ id: reused.id }, { $set: { revokedAt: new Date().toISOString(), revokeReason: "refresh token reuse" } });
      await audit({ actor: { type: "system" }, action: "auth.refresh_reuse_detected", category: "security", targetType: "admin", targetId: reused.adminId, result: "denied", meta: { sessionId: reused.id }, req });
    }
    return null;
  }
  const now = Date.now();
  if (session.revokedAt || new Date(session.expiresAt).getTime() < now) return null;
  if (session.lastSeenAt && now - new Date(session.lastSeenAt).getTime() > SESSION_IDLE_MS) {
    await AdminSessionModel.updateOne({ id: session.id }, { $set: { revokedAt: new Date().toISOString(), revokeReason: "idle timeout" } });
    return null;
  }
  const admin = lean<AdminUser | null>(await AdminUserModel.findOne({ id: session.adminId }).lean());
  if (!admin || admin.status !== "active") return null;
  const next = randomToken();
  const updated = await AdminSessionModel.updateOne(
    { id: session.id, refreshHash: hash },
    { $set: { refreshHash: hashToken(next), lastSeenAt: new Date().toISOString() }, $push: { previousRefreshHashes: { $each: [hash], $slice: -20 } } },
  );
  if (updated.modifiedCount !== 1) return null;
  return { admin, session, refresh: next, accessToken: await signAccess(admin.id, session.id) };
}

/** Authentication + session + account checks for every admin API call. */
export async function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in required", code: "ADMIN_AUTH" });
    const { payload } = await jwtVerify(header.slice(7), accessKey(), { audience: "orbitly-admin" });
    const session = lean<AdminSession | null>(await AdminSessionModel.findOne({ id: payload.sid }).lean());
    const now = Date.now();
    if (!session || session.adminId !== payload.sub || session.revokedAt || new Date(session.expiresAt).getTime() < now) {
      return res.status(401).json({ error: "Session ended. Sign in again.", code: "ADMIN_AUTH" });
    }
    const admin = lean<AdminUser | null>(await AdminUserModel.findOne({ id: session.adminId }).lean());
    if (!admin || admin.status !== "active" || !admin.mfaEnabled) {
      return res.status(401).json({ error: "Administrator access revoked.", code: "ADMIN_AUTH" });
    }
    const roles = await rolesFor(admin.roleIds);
    req.admin = {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      roleIds: admin.roleIds,
      permissions: permissionsOf(roles),
      scope: scopeOf(roles),
      sessionId: session.id,
      session,
    };
    if (!session.lastSeenAt || now - new Date(session.lastSeenAt).getTime() > 60_000) {
      void AdminSessionModel.updateOne({ id: session.id }, { $set: { lastSeenAt: new Date().toISOString() } });
    }
    next();
  } catch {
    return res.status(401).json({ error: "Session ended. Sign in again.", code: "ADMIN_AUTH" });
  }
}

export function actorOf(req: AdminRequest) {
  const a = req.admin!;
  return { type: "admin" as const, id: a.id, roles: a.roleIds, sessionId: a.sessionId };
}

/** All listed permissions are required. Denials are audited. */
export function requirePermission(...perms: Permission[]) {
  return async (req: AdminRequest, res: Response, next: NextFunction) => {
    const admin = req.admin;
    if (!admin) return res.status(401).json({ error: "Sign in required", code: "ADMIN_AUTH" });
    const missing = perms.filter((p) => !admin.permissions.has(p));
    if (!missing.length) return next();
    await audit({ actor: actorOf(req), action: "admin.permission_denied", category: "security", result: "denied", meta: { missing, path: req.path, method: req.method }, req }).catch(() => undefined);
    return res.status(403).json({ error: "You don't have permission to do this.", code: "FORBIDDEN", missing });
  };
}

export function hasPermission(req: AdminRequest, perm: Permission) {
  return Boolean(req.admin?.permissions.has(perm));
}

export function stepUpFresh(req: AdminRequest) {
  const at = req.admin?.session.stepUpAt;
  return Boolean(at && Date.now() - new Date(at).getTime() < STEP_UP_WINDOW_MS);
}

/** High-risk actions: the admin must have re-entered an MFA code in the last 5 minutes. */
export function requireStepUp(req: AdminRequest, res: Response, next: NextFunction) {
  if (stepUpFresh(req)) return next();
  return res.status(403).json({ error: "Confirm with your authenticator code to continue.", code: "STEP_UP_REQUIRED" });
}

export async function revokeSessions(adminId: string, reason: string, exceptSessionId?: string) {
  await AdminSessionModel.updateMany(
    { adminId, revokedAt: { $exists: false }, ...(exceptSessionId ? { id: { $ne: exceptSessionId } } : {}) },
    { $set: { revokedAt: new Date().toISOString(), revokeReason: reason } },
  );
}
