/**
 * One-off fix for accounts grandfathered by migrate:access before the `grandfathered` flag existed:
 * the migration said they "kept access", but its requirement re-check still hid creators who had
 * never uploaded a newly mandatory document. This marks them (from the audit log) and re-derives
 * their flags. Only "not uploaded yet" is forgiven; rejected/expired/revoked documents still hide.
 *
 *   npm --prefix server run backfill:grandfathered            # dry run, writes nothing
 *   npm --prefix server run backfill:grandfathered -- --confirm
 */
import "dotenv/config";
import mongoose from "mongoose";
import { connectMongo } from "../db/mongo.js";
import { UserModel } from "../db/models.js";
import { AuditLogModel } from "../admin/models.js";
import { audit } from "../admin/audit.js";
import { refreshVerificationFlags } from "../services/verification.js";

const confirm = process.argv.includes("--confirm");

async function main() {
  await connectMongo();
  const ids = (await AuditLogModel.distinct("targetId", { action: "application.grandfathered" })) as string[];
  const users = await UserModel.find({ id: { $in: ids }, grandfathered: { $ne: true } }).lean();
  console.log(`${users.length} grandfathered account(s) to mark. Mode: ${confirm ? "WRITE" : "DRY RUN (nothing written)"}`);
  for (const u of users as { id: string; name?: string; requirementsMet?: boolean }[]) {
    if (!confirm) {
      console.log(` - ${u.name || u.id}`);
      continue;
    }
    await UserModel.updateOne({ id: u.id }, { $set: { grandfathered: true } });
    const flags = await refreshVerificationFlags(u.id);
    await audit({
      actor: { type: "system", id: "migration" },
      action: "application.grandfather_backfill",
      category: "application",
      targetType: "user",
      targetId: u.id,
      before: { requirementsMet: Boolean(u.requirementsMet) },
      after: { grandfathered: true, requirementsMet: Boolean(flags?.requirementsMet) },
      reason: "Existing account kept access at cut-over; missing new documents no longer hide it",
    });
    console.log(` - ${u.name || u.id}: requirementsMet ${Boolean(u.requirementsMet)} -> ${Boolean(flags?.requirementsMet)}`);
  }
  if (!confirm) console.log("Re-run with --confirm to apply.");
  await mongoose.disconnect();
}

void main();
