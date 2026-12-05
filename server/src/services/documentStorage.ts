/**
 * Private document storage.
 *
 * - Files live outside any public folder, named by random id (never the user's filename).
 * - Contents are AES-256-GCM encrypted at rest with DOCUMENT_ENCRYPTION_KEY.
 * - The type is decided from the file's bytes (JPEG/PNG/WebP/PDF only); PDFs with active
 *   content (JavaScript, launch actions, embedded files) are refused.
 * - With CLAMAV_HOST set, every upload is scanned by clamd before anyone can open it;
 *   infected files are deleted. Without it, documents are marked "not_scanned".
 * - Admins open files only through short-lived signed links checked against their session.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { mkdir, open, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SignJWT, jwtVerify } from "jose";
import { config } from "../config.js";
import { HttpError } from "./txn.js";

export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function storageDir() {
  return config.documentDir ? path.resolve(config.documentDir) : path.join(serverRoot, "storage", "documents");
}

let warnedDevKey = false;

function encryptionKey() {
  if (config.documentKey) {
    const key = Buffer.from(config.documentKey, "base64");
    if (key.length !== 32) throw new HttpError(503, "DOCUMENT_ENCRYPTION_KEY must be 32 bytes, base64-encoded.");
    return key;
  }
  if (config.isProduction) throw new HttpError(503, "Document storage is not configured (DOCUMENT_ENCRYPTION_KEY missing).", "STORAGE_UNCONFIGURED");
  if (!warnedDevKey) {
    console.warn("[documents] DOCUMENT_ENCRYPTION_KEY not set: using a key derived from the dev secret. Never do this in production.");
    warnedDevKey = true;
  }
  return Buffer.from(hkdfSync("sha256", config.adminSecret, "orbitly", "documents-dev", 32));
}

export type SniffedType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export function sniffType(buf: Buffer): SniffedType | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  return null;
}

/** Refuses PDFs that can run code or carry other files. */
export function pdfActiveContent(buf: Buffer) {
  const text = buf.toString("latin1");
  const found = ["/JavaScript", "/JS", "/Launch", "/EmbeddedFile", "/RichMedia", "/XFA"].filter((marker) =>
    new RegExp(`${marker.replace("/", "\\/")}(?![A-Za-z])`).test(text),
  );
  return found;
}

export function validateUpload(buf: Buffer) {
  if (!buf.length) throw new HttpError(400, "The file is empty.");
  if (buf.length > MAX_DOCUMENT_BYTES) throw new HttpError(413, "Files can be at most 8 MB.");
  const type = sniffType(buf);
  if (!type) throw new HttpError(415, "Upload a JPEG, PNG, WebP or PDF file.", "UNSUPPORTED_TYPE");
  if (type === "application/pdf") {
    const active = pdfActiveContent(buf);
    if (active.length) throw new HttpError(422, "This PDF contains scripts or embedded content and can't be accepted. Export it again as a plain PDF or upload a photo.", "UNSAFE_PDF");
  }
  return type;
}

export type ScanResult = { status: "clean" | "infected" | "not_scanned" | "error"; detail?: string };

/** clamd INSTREAM protocol. */
export async function scanBuffer(buf: Buffer): Promise<ScanResult> {
  if (!config.clamavHost) return { status: "not_scanned", detail: "No malware scanner configured (CLAMAV_HOST)" };
  const [host, portRaw] = config.clamavHost.split(":");
  const port = Number(portRaw || 3310);
  return new Promise<ScanResult>((resolve) => {
    const socket = connect({ host, port });
    let reply = "";
    const done = (result: ScanResult) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(30_000, () => done({ status: "error", detail: "scanner timeout" }));
    socket.on("error", (error) => done({ status: "error", detail: error.message }));
    socket.on("data", (chunk) => {
      reply += chunk.toString();
    });
    socket.on("end", () => {
      if (/OK\s*\0?$/.test(reply.trim())) done({ status: "clean" });
      else if (/FOUND/.test(reply)) done({ status: "infected", detail: reply.replace(/\0/g, "").trim() });
      else done({ status: "error", detail: reply.replace(/\0/g, "").trim() || "no reply" });
    });
    socket.on("connect", () => {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < buf.length; i += 64 * 1024) {
        const chunk = buf.subarray(i, i + 64 * 1024);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(chunk.length);
        socket.write(len);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}

function filePath(storageKey: string) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(storageKey)) throw new HttpError(400, "Invalid storage key");
  return path.join(storageDir(), `${storageKey}.bin`);
}

export async function saveEncrypted(storageKey: string, buf: Buffer) {
  const key = encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(buf), cipher.final()]);
  await mkdir(storageDir(), { recursive: true, mode: 0o700 });
  await writeFile(filePath(storageKey), Buffer.concat([iv, cipher.getAuthTag(), enc]), { mode: 0o600, flag: "wx" });
}

export async function readDecrypted(storageKey: string) {
  const raw = await readFile(filePath(storageKey));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
}

/** Overwrites with random bytes before unlinking (best effort on SSD/copy-on-write disks). */
export async function secureDelete(storageKey: string) {
  const file = filePath(storageKey);
  try {
    const { size } = await stat(file);
    const handle = await open(file, "r+");
    await handle.write(randomBytes(size), 0, size, 0);
    await handle.sync();
    await handle.close();
    await unlink(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

const linkKey = () => new TextEncoder().encode(`${config.adminSecret}:document-links`);

/** 2-minute link bound to one admin session and one document. */
export async function signDocumentLink(input: { documentId: string; adminId: string; sessionId: string; disposition: "inline" | "attachment" }) {
  return new SignJWT({ ...input, purpose: "document" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("2m")
    .sign(linkKey());
}

export async function verifyDocumentLink(token: string) {
  const { payload } = await jwtVerify(token, linkKey());
  if (payload.purpose !== "document") throw new Error("wrong token");
  return payload as unknown as { documentId: string; adminId: string; sessionId: string; disposition: "inline" | "attachment" };
}
