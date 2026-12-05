/**
 * Creates the first super admin invitation. Refuses if an active super admin exists.
 * Prints a one-time invitation link (72 h). There are no default credentials.
 *
 *   npm --prefix server run admin:bootstrap -- --email you@company.com --name "Your Name"
 */
import mongoose from "mongoose";
import { nanoid } from "nanoid";
import { connectMongo } from "../db/mongo.js";
import { AdminUserModel } from "../admin/models.js";
import { audit } from "../admin/audit.js";
import { hashToken, randomToken } from "../admin/crypto.js";
import { ensureDefaultRoles } from "../admin/session.js";
import { config } from "../config.js";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = (arg("email") || "").toLowerCase().trim();
  const name = (arg("name") || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || name.length < 2) {
    throw new Error('Usage: admin:bootstrap -- --email you@company.com --name "Your Name"');
  }
  await connectMongo();
  await ensureDefaultRoles();
  if (await AdminUserModel.exists({ roleIds: "super_admin", status: "active" })) {
    throw new Error("An active super admin already exists. Invite new admins from the admin panel.");
  }
  const token = randomToken();
  const now = new Date().toISOString();
  const existing = await AdminUserModel.findOne({ email }).lean();
  const id = (existing?.id as string) || `adm_${nanoid(12)}`;
  await AdminUserModel.updateOne(
    { email },
    {
      $set: { roleIds: ["super_admin"], status: existing?.status === "active" ? "active" : "invited", inviteTokenHash: hashToken(token), inviteExpiresAt: new Date(Date.now() + 72 * 3600_000).toISOString(), updatedAt: now },
      $setOnInsert: { id, email, name, createdAt: now, invitedBy: "bootstrap" },
    },
    { upsert: true },
  );
  await audit({ actor: { type: "system", id: "bootstrap" }, action: "admin.bootstrap_invite", category: "admin", targetType: "admin", targetId: id, after: { email, roleIds: ["super_admin"] } });
  console.log(`\nSuper admin invitation for ${email} (valid 72 hours, shown once):\n\n  ${config.adminAppUrl}#invite=${encodeURIComponent(token)}\n`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await mongoose.disconnect();
  process.exit(1);
});
