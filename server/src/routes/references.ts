/**
 * Reference images and videos a brand attaches to a booking request.
 *
 * - Files are kept outside any public folder under a random id (never the uploader's filename).
 * - The type comes from the file's bytes: JPEG, PNG, WebP, MP4/MOV or WebM only.
 * - Only the brand who uploaded a file, and creators who received a booking that uses it, can open it.
 */
import express, { Router } from "express";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nanoid } from "nanoid";
import { BookingModel } from "../db/models.js";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { requireCapability } from "../services/accessPolicy.js";
import { fail, ok } from "../utils/http.js";

export const MAX_REFERENCE_BYTES = 25 * 1024 * 1024;
const UPLOADS_PER_HOUR = 30;

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dir = () => path.join(process.env.REFERENCE_DIR ? path.resolve(process.env.REFERENCE_DIR) : path.join(serverRoot, "storage", "references"));

type Meta = { id: string; ownerUserId: string; mime: string; kind: "image" | "video"; name: string; size: number; at: string };

export function sniffMedia(buf: Buffer): { mime: string; kind: "image" | "video" } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", kind: "image" };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", kind: "image" };
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return { mime: "image/webp", kind: "image" };
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii");
    return { mime: brand.startsWith("qt") ? "video/quicktime" : "video/mp4", kind: "video" };
  }
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return { mime: "video/webm", kind: "video" };
  return null;
}

const recent = new Map<string, number[]>();
function underLimit(userId: string, now: number) {
  const list = (recent.get(userId) || []).filter((t) => now - t < 3600_000);
  if (list.length >= UPLOADS_PER_HOUR) return false;
  list.push(now);
  recent.set(userId, list);
  return true;
}

export const referencesRouter = Router();
referencesRouter.use(requireAuth);

referencesRouter.post(
  "/",
  requireCapability("bookings.create"),
  express.raw({ type: () => true, limit: MAX_REFERENCE_BYTES }),
  async (req: AuthedRequest, res) => {
    try {
      if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || !buf.length) return fail(res, new Error("Choose a file to upload"), 400);
      const type = sniffMedia(buf);
      if (!type) return fail(res, new Error("Only JPG, PNG, WebP images or MP4, MOV, WebM videos"), 415);
      if (!underLimit(req.user!.id, Date.now())) return fail(res, new Error("Too many uploads. Try again in an hour."), 429);
      const id = nanoid(16);
      const rawName = String(req.header("x-file-name") || "");
      let name = "reference";
      try {
        name = decodeURIComponent(rawName).replace(/[^\w .()-]/g, "").slice(0, 80) || "reference";
      } catch {
        /* keep the default */
      }
      const meta: Meta = { id, ownerUserId: req.user!.id, ...type, name, size: buf.length, at: new Date().toISOString() };
      await mkdir(dir(), { recursive: true });
      await writeFile(path.join(dir(), `${id}.bin`), buf);
      await writeFile(path.join(dir(), `${id}.json`), JSON.stringify(meta));
      return ok(res, { file: { id, kind: meta.kind, name: meta.name, size: meta.size } }, 201);
    } catch (error) {
      return fail(res, error);
    }
  },
);

referencesRouter.get("/:id", async (req: AuthedRequest, res) => {
  try {
    const id = req.params.id;
    if (!/^[\w-]{8,40}$/.test(id)) return fail(res, new Error("Not found"), 404);
    let meta: Meta;
    try {
      meta = JSON.parse(await readFile(path.join(dir(), `${id}.json`), "utf8")) as Meta;
    } catch {
      return fail(res, new Error("Not found"), 404);
    }
    const user = req.user!;
    let allowed = meta.ownerUserId === user.id;
    if (!allowed && user.role === "creator") {
      const creator = await store.findCreatorByUserId(user.id);
      allowed = Boolean(creator && (await BookingModel.exists({ creatorId: creator.id, "references.fileId": id })));
    }
    if (!allowed) return fail(res, new Error("Not found"), 404);
    const buf = await readFile(path.join(dir(), `${id}.bin`));
    res.setHeader("Content-Type", meta.mime);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.send(buf);
  } catch (error) {
    return fail(res, error);
  }
});
