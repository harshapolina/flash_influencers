import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";

/**
 * Small in-memory rate limiter keyed by IP + route. Enough to slow down password and OTP guessing on a
 * single server; put a shared store (Redis) behind it when running several instances.
 */
export function rateLimit({ windowMs, max }: { windowMs: number; max: number }) {
  // Looser in development, where the emulator and browser share one IP and accounts are switched often.
  if (config.isDev) max *= 10;
  const hits = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, hit] of hits) if (hit.resetAt <= now) hits.delete(key);
  }, windowMs).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const hit = hits.get(key);
    if (!hit || hit.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    hit.count += 1;
    if (hit.count > max) {
      res.setHeader("Retry-After", String(Math.ceil((hit.resetAt - now) / 1000)));
      return res.status(429).json({ error: "Too many attempts. Please wait a few minutes and try again." });
    }
    return next();
  };
}
