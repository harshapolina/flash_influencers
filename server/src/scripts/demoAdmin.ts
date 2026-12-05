/**
 * Development only: a demo super admin for testing the admin console. Refuses to run in production.
 *
 *   npm --prefix server run admin:demo              create (or reset) the demo admin
 *   npm --prefix server run admin:demo -- --code    print the current 6-digit sign-in code
 *   npm --prefix server run admin:demo -- --remove  disable it and sign it out everywhere
 *
 * Credentials are written to server/.env.demo-admin (git-ignored), never printed.
 * Remove the demo admin before creating your real super admin with admin:bootstrap.
 */
import { randomBytes } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { connectMongo } from "../db/mongo.js";
import { AdminSessionModel, AdminUserModel } from "../admin/models.js";
import { audit } from "../admin/audit.js";
import { currentStep, newTotpSecret, seal, totpAt, unseal } from "../admin/crypto.js";
import { ensureDefaultRoles } from "../admin/session.js";
import { hashPassword } from "../utils/crypto.js";

const EMAIL = "demo-admin@orbitly.dev";
const NAME = "Demo Admin";
const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env.demo-admin");

async function create() {
  await ensureDefaultRoles();
  const password = `Orbitly-Demo-${randomBytes(6).toString("base64url")}-9`;
  const secret = newTotpSecret();
  const now = new Date().toISOString();
  const existing = await AdminUserModel.findOne({ email: EMAIL }).lean();
  const id = (existing?.id as string) || `adm_demo_${randomBytes(4).toString("hex")}`;
  await AdminUserModel.updateOne(
    { email: EMAIL },
    {
      $set: {
        name: NAME,
        roleIds: ["super_admin"],
        status: "active",
        passwordHash: await hashPassword(password),
        mfaEnabled: true,
        mfaSecretEnc: seal(secret),
        recoveryCodeHashes: [],
        lastTotpStep: 0,
        failedLogins: 0,
        updatedAt: now,
      },
      $unset: { lockedUntil: 1, inviteTokenHash: 1, inviteExpiresAt: 1 },
      $setOnInsert: { id, email: EMAIL, createdAt: now, invitedBy: "demo-script" },
    },
    { upsert: true },
  );
  // A reset signs out any old sessions of the demo account.
  await AdminSessionModel.updateMany({ adminId: id, revokedAt: { $exists: false } }, { $set: { revokedAt: now, revokeReason: "demo admin reset" } });
  await audit({ actor: { type: "system", id: "demo-script" }, action: "admin.demo_created", category: "admin", targetType: "admin", targetId: id, after: { email: EMAIL, roleIds: ["super_admin"] } });
  writeFileSync(
    FILE,
    [
      "# Orbitly DEMO admin (development only). Remove with: npm --prefix server run admin:demo -- --remove",
      `DEMO_ADMIN_EMAIL=${EMAIL}`,
      `DEMO_ADMIN_PASSWORD=${password}`,
      "# Sign-in code: run  npm --prefix server run admin:demo -- --code",
      "# or add this key to Google Authenticator (enter a setup key, time based):",
      `DEMO_ADMIN_TOTP_KEY=${secret}`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
  console.log(`Demo admin ready (${existing ? "reset" : "created"}). Credentials saved to ${FILE}`);
}

async function code() {
  const admin = await AdminUserModel.findOne({ email: EMAIL, status: "active" }).lean();
  if (!admin?.mfaSecretEnc) throw new Error("No active demo admin. Run admin:demo first.");
  const step = currentStep();
  const left = 30 - (Math.floor(Date.now() / 1000) % 30);
  console.log(`${totpAt(unseal(admin.mfaSecretEnc as string), step)}  (valid ~${left}s, one use)`);
}

async function remove() {
  const admin = await AdminUserModel.findOne({ email: EMAIL }).lean();
  if (admin) {
    const now = new Date().toISOString();
    await AdminUserModel.updateOne({ email: EMAIL }, { $set: { status: "revoked", updatedAt: now }, $unset: { passwordHash: 1, mfaSecretEnc: 1 } });
    await AdminSessionModel.updateMany({ adminId: admin.id, revokedAt: { $exists: false } }, { $set: { revokedAt: now, revokeReason: "demo admin removed" } });
    await audit({ actor: { type: "system", id: "demo-script" }, action: "admin.demo_removed", category: "admin", targetType: "admin", targetId: admin.id as string });
  }
  if (existsSync(FILE)) rmSync(FILE);
  console.log(admin ? "Demo admin removed and signed out everywhere." : "No demo admin to remove.");
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("The demo admin is for development only.");
  await connectMongo();
  if (process.argv.includes("--remove")) await remove();
  else if (process.argv.includes("--code")) await code();
  else await create();
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await mongoose.disconnect();
  process.exit(1);
});

