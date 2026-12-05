import bcrypt from "bcryptjs";
import { createHash, randomInt } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { config } from "../config.js";

const secret = new TextEncoder().encode(config.jwtSecret);

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function hashOtp(code: string) {
  return createHash("sha256").update(`${code}:${config.jwtSecret}`).digest("hex");
}

export function generateOtp() {
  return String(randomInt(100000, 999999));
}

/** Keep sessions alive ~5 weeks so the app does not ask for login every launch. */
const SESSION_TTL = "35d";

export async function signToken(payload: { sub: string; role: string; email: string; tv?: number }) {
  return new SignJWT({ ...payload, tv: payload.tv ?? 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(SESSION_TTL)
    .sign(secret);
}

export async function verifyToken(token: string) {
  const { payload } = await jwtVerify(token, secret);
  return payload as { sub: string; role: "brand" | "creator"; email: string; tv?: number };
}

/** Token for a user, bound to their current tokenVersion so a block/revoke kills it. */
export class AccountLockedError extends Error {
  status = 403;
  code = "ACCOUNT_BLOCKED";
  constructor() {
    super("This account has been blocked. If you think this is a mistake, write to the Orbitly support team.");
  }
}

/** Every user sign-in path issues its token here, so blocked/deleted accounts can't get one. */
export function issueUserToken(user: { id: string; role: string; email: string; tokenVersion?: number; accountStatus?: string }) {
  if (user.accountStatus === "blocked" || user.accountStatus === "deleted") return Promise.reject(new AccountLockedError());
  return signToken({ sub: user.id, role: user.role, email: user.email, tv: user.tokenVersion ?? 0 });
}
