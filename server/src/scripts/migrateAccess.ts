/**
 * One-off migration for accounts created before the review system.
 *
 *   npm --prefix server run migrate:access -- --dry-run
 *   npm --prefix server run migrate:access -- --confirm [--grandfather]
 *
 * Without --grandfather: every user without a status gets draft/restricted (or
 * pending_review if they finished onboarding) and must be reviewed.
 * With --grandfather: users who finished onboarding before the cut-over keep marketplace
 * access (approved/active), recorded as a system decision in the audit log.
 * Always: fills city/cityKey, creates the Application record, recomputes verification flags.
 * Nothing is deleted. Rollback: see docs/ADMIN.md ("Rolling back the access migration").
 */
import mongoose from "mongoose";
import { connectMongo } from "../db/mongo.js";
import { UserModel, lean } from "../db/models.js";
import type { User } from "../db/types.js";
import { ApplicationModel } from "../admin/models.js";
import { audit } from "../admin/audit.js";
import { ensureDefaultRoles } from "../admin/session.js";
import { ensureApplication, userCity } from "../services/applications.js";
import { cityKeyOf } from "../services/capacity.js";
import { ensureDefaultRequirements, refreshVerificationFlags } from "../services/verification.js";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run") || !args.has("--confirm");
const grandfather = args.has("--grandfather");

async function main() {
  if (dryRun) {
    // A dry run must not touch the database: no index builds, no new collections, no seeding.
    mongoose.set("autoIndex", false);
    mongoose.set("autoCreate", false);
  }
  await connectMongo();
  console.log(`Database: ${mongoose.connection.host}/${mongoose.connection.name}`);
  if (!dryRun) {
    await ensureDefaultRoles();
    await ensureDefaultRequirements();
  }
  const users = (await UserModel.find({ $or: [{ applicationStatus: { $exists: false } }, { accountStatus: { $exists: false } }, { applicationStatus: null }] }).lean()).map((u) => lean<User>(u));
  console.log(`${users.length} account(s) without review status. Mode: ${dryRun ? "DRY RUN (nothing written)" : "WRITE"}; grandfather=${grandfather}`);
  const plan = { approved: 0, pending: 0, draft: 0 };
  for (const user of users) {
    const target = user.onboardingDone ? (grandfather ? "approved" : "pending_review") : "draft";
    plan[target === "approved" ? "approved" : target === "pending_review" ? "pending" : "draft"] += 1;
    if (dryRun) continue;
    const city = userCity(user);
    await UserModel.updateOne(
      { id: user.id },
      {
        $set: {
          applicationStatus: target,
          accountStatus: target === "approved" ? "active" : "restricted",
          ...(grandfather && target === "approved" ? { grandfathered: true } : {}),
          tokenVersion: user.tokenVersion ?? 0,
          ...(city ? { city: city.split(",")[0].trim(), cityKey: cityKeyOf(city) } : {}),
        },
      },
    );
    const fresh = lean<User>(await UserModel.findOne({ id: user.id }).lean());
    const app = await ensureApplication(fresh);
    if (app.status !== target) {
      await ApplicationModel.updateOne({ id: app.id }, { $set: { status: target, ...(target !== "draft" ? { submittedAt: user.updatedAt || user.createdAt } : {}) }, $push: { history: { from: "none", to: target, byType: "system", at: new Date().toISOString(), reason: "access migration" } } });
    }
    await refreshVerificationFlags(user.id);
    await audit({
      actor: { type: "system", id: "migration" },
      action: grandfather && target === "approved" ? "application.grandfathered" : "application.migrated",
      category: "application",
      targetType: "user",
      targetId: user.id,
      after: { applicationStatus: target },
      reason: grandfather && target === "approved" ? "Existing onboarded account kept access at cut-over" : "Existing account entered the review workflow",
    });
  }
  console.log(`Plan: ${plan.approved} approved (grandfathered), ${plan.pending} pending review, ${plan.draft} draft.`);
  if (dryRun) console.log("Re-run with --confirm to apply.");
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
