/** TOTP (RFC 6238), secret sealing and token hashing for the admin system. No extra deps. */
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string) {
  const clean = input.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32.indexOf(ch);
    if (idx < 0) throw new Error("Invalid base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

const STEP_SECONDS = 30;

export function totpAt(secretB32: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secretB32)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, "0");
}

export function currentStep(now = Date.now()) {
  return Math.floor(now / 1000 / STEP_SECONDS);
}

/**
 * Checks a 6-digit code against the previous, current and next step.
 * Returns the matched step so the caller can reject replays (step <= lastUsedStep).
 */
export function verifyTotp(secretB32: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const step = currentStep(now);
  for (const candidate of [step - 1, step, step + 1]) {
    const expected = Buffer.from(totpAt(secretB32, candidate));
    if (timingSafeEqual(expected, Buffer.from(code))) return candidate;
  }
  return null;
}

export function newTotpSecret() {
  return base32Encode(randomBytes(20));
}

export function otpauthUri(secretB32: string, email: string) {
  const issuer = "Orbitly Admin";
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${email}`)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
}

function derivedKey(label: string, material: string) {
  return Buffer.from(hkdfSync("sha256", material, "orbitly", label, 32));
}

const sealKey = () => derivedKey("admin-seal", config.adminSecret);

/** AES-256-GCM seal for small secrets (TOTP seeds). Format: iv.tag.ciphertext (base64url). */
export function seal(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

export function unseal(sealed: string) {
  const [iv, tag, enc] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", sealKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}

/** Opaque random token for invites/refresh tokens; only its hash is stored. */
export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string) {
  return createHmac("sha256", derivedKey("token-hash", config.adminSecret)).update(token).digest("hex");
}

export function sha256(data: Buffer | string) {
  return createHash("sha256").update(data).digest("hex");
}

export function auditMac(payload: string) {
  return createHmac("sha256", derivedKey("audit", config.auditKey)).update(payload).digest("hex");
}

export function safeEqualHex(a: string, b: string) {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

const COMMON_PASSWORDS = new Set([
  "password1234",
  "123456789012",
  "qwertyuiop12",
  "adminadmin12",
  "orbitly12345",
  "letmein12345",
  "welcome12345",
]);

/** Admin password policy: 12+ chars, 3 of 4 classes, not the email, not a known-common one. */
export function passwordProblem(password: string, email: string) {
  if (password.length < 12) return "Use at least 12 characters";
  if (password.length > 128) return "Use at most 128 characters";
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (classes < 3) return "Mix at least three of: lower-case, upper-case, digits, symbols";
  const local = email.split("@")[0]?.toLowerCase() || "";
  if (local.length >= 4 && password.toLowerCase().includes(local)) return "Don't include your email in the password";
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return "That password is too common";
  return null;
}
