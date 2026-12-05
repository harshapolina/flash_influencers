import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { HttpError } from "../services/txn.js";

/** Wraps an async handler: HttpError → its status, ZodError → 400, anything else → 500 without details. */
export function route<R extends Request>(fn: (req: R, res: Response) => Promise<unknown>) {
  return (req: Request, res: Response, _next: NextFunction) => {
    fn(req as R, res).catch((error) => sendError(res, error));
  };
}

export function sendError(res: Response, error: unknown) {
  if (res.headersSent) return;
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message, code: error.code, details: error.details });
  }
  if (error instanceof ZodError) {
    return res.status(400).json({ error: "Validation failed", code: "VALIDATION", details: error.flatten() });
  }
  console.error(error);
  return res.status(500).json({ error: "Something went wrong. Try again." });
}

export function pageParams(query: Record<string, unknown>, maxSize = 100) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, Number(query.pageSize) || 25));
  return { page, pageSize, skip: (page - 1) * pageSize };
}

/** Escapes user text for use inside a RegExp (search boxes → no regex injection). */
export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  if (!domain) return "•••";
  return `${local.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, local.length - 2)))}@${domain}`;
}

export function maskPhone(phone?: string) {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  return digits.length <= 4 ? "••••" : `${"•".repeat(digits.length - 4)}${digits.slice(-4)}`;
}
