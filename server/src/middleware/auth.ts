import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../utils/crypto.js";
import { store } from "../db/store.js";
import type { User } from "../db/types.js";
import { isLockedOut } from "../services/accessPolicy.js";
import { trackActivity } from "../services/activity.js";

export type AuthedRequest = Request & { user?: User; requestId?: string };

/** Loads the user behind a token; null if the token is stale (revoked) or the account is locked out. */
export async function userForToken(token: string) {
  const payload = await verifyToken(token);
  const user = await store.findUserById(payload.sub);
  if (!user) return { user: null, reason: "Unauthorized" as const };
  if ((payload.tv ?? 0) !== (user.tokenVersion ?? 0)) return { user: null, reason: "Session revoked" as const };
  if (isLockedOut(user)) return { user: null, reason: "Account blocked" as const };
  return { user, reason: null };
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const { user, reason } = await userForToken(header.slice(7));
    if (!user) {
      if (reason === "Account blocked") {
        return res.status(403).json({ error: "This account can no longer be used.", code: "ACCOUNT_BLOCKED" });
      }
      return res.status(401).json({ error: reason === "Session revoked" ? "Session expired. Sign in again." : "Unauthorized" });
    }
    req.user = user;
    trackActivity(user);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next();
  userForToken(header.slice(7))
    .then(({ user }) => {
      req.user = user ?? undefined;
      if (user) trackActivity(user);
      next();
    })
    .catch(() => next());
}
