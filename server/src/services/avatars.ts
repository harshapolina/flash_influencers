/** Public profile photos: the picture brands see on a creator's card. Kept apart from the
 * encrypted verification documents (those are reviewer-only), but the same upload is also filed
 * as the profile_photo document so the verification requirement moves into review. */
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nanoid } from "nanoid";
import { HttpError } from "./txn.js";
import { validateUpload } from "./documentStorage.js";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const AVATAR_DIR = path.join(serverRoot, "storage", "avatars");
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const FILE_RE = /^[A-Za-z0-9_-]{6,40}\.(jpg|png|webp)$/;
export const AVATAR_ROUTE = "/api/creators/avatar/";

/** Validates the bytes, stores them and returns the public URL. Replaces the user's previous file. */
export async function saveAvatar(userId: string, buf: Buffer, previousUrl?: string) {
  const type = validateUpload(buf);
  const ext = EXT[type];
  if (!ext) throw new HttpError(415, "Upload a JPEG, PNG or WebP photo.", "UNSUPPORTED_TYPE");
  await mkdir(AVATAR_DIR, { recursive: true });
  const safeUser = userId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24) || "u";
  const file = `${safeUser}-${nanoid(8).replace(/[^A-Za-z0-9_-]/g, "x")}.${ext}`;
  await writeFile(path.join(AVATAR_DIR, file), buf, { flag: "wx" });
  if (previousUrl?.startsWith(AVATAR_ROUTE)) {
    const old = previousUrl.slice(AVATAR_ROUTE.length);
    if (FILE_RE.test(old)) await unlink(path.join(AVATAR_DIR, old)).catch(() => {});
  }
  return `${AVATAR_ROUTE}${file}`;
}

export async function readAvatar(file: string) {
  if (!FILE_RE.test(file)) throw new HttpError(404, "Not found");
  const ext = file.split(".").pop() as "jpg" | "png" | "webp";
  const type = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
  const buf = await readFile(path.join(AVATAR_DIR, file)).catch(() => null);
  if (!buf) throw new HttpError(404, "Not found");
  return { buf, type };
}

/** Deletes a stored image by its public URL (only files this module created). */
export async function deleteStoredImage(url: string) {
  if (!url.startsWith(AVATAR_ROUTE)) return;
  const file = url.slice(AVATAR_ROUTE.length);
  if (FILE_RE.test(file)) await unlink(path.join(AVATAR_DIR, file)).catch(() => {});
}

export const MAX_COVERS = 3;
