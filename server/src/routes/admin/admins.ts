/**
 * Administrators and roles. Guards against privilege escalation:
 *  - you can only grant roles whose permissions you hold yourself;
 *  - only a super admin can grant the super admin role;
 *  - nobody changes their own roles or status;
 *  - the last active super admin can't be removed.
 */
import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { lean } from "../../db/models.js";
import { AdminRoleModel, AdminUserModel } from "../../admin/models.js";
import { audit } from "../../admin/audit.js";
import { hashToken, randomToken } from "../../admin/crypto.js";
import { route } from "../../admin/http.js";
import { ALL_PERMISSIONS, PERMISSIONS, isPermission } from "../../admin/permissions.js";
import { type AdminRequest, type AdminRole, type AdminUser, actorOf, publicAdmin, requirePermission, requireStepUp, revokeSessions, rolesFor } from "../../admin/session.js";
import { HttpError } from "../../services/txn.js";
import { sendMail } from "../../services/mail.js";
import { config } from "../../config.js";

export const adminAdminsRouter = Router();

const INVITE_TTL_MS = 72 * 3600_000;

async function assertCanGrant(req: AdminRequest, roleIds: string[]) {
  const roles = await rolesFor(roleIds);
  if (roles.length !== new Set(roleIds).size) throw new HttpError(400, "Unknown role");
  const mine = req.admin!.permissions;
  for (const role of roles) {
    if (role.id === "super_admin" && !req.admin!.roleIds.includes("super_admin")) {
      throw new HttpError(403, "Only a super admin can grant the super admin role.", "ESCALATION");
    }
    const beyond = role.permissions.filter((p) => isPermission(p) && !mine.has(p));
    if (beyond.length) throw new HttpError(403, `You can't grant permissions you don't have: ${beyond.join(", ")}`, "ESCALATION");
  }
}

async function activeSuperAdmins(excludeId?: string) {
  return AdminUserModel.countDocuments({ roleIds: "super_admin", status: "active", ...(excludeId ? { id: { $ne: excludeId } } : {}) });
}

async function issueInvite(admin: { id: string; email: string; name: string }, reset: boolean) {
  const token = randomToken();
  await AdminUserModel.updateOne({ id: admin.id }, { $set: { inviteTokenHash: hashToken(token), inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString() } });
  const link = `${config.adminAppUrl}#invite=${encodeURIComponent(token)}`;
  const mail = await sendMail(
    admin.email,
    reset ? "Reset your Orbitly Admin sign-in" : "You're invited to Orbitly Admin",
    reset
      ? `Hi ${admin.name}, a super admin reset your admin sign-in. Set a new password and enrol your authenticator app. This link expires in 72 hours.`
      : `Hi ${admin.name}, you've been invited to administer Orbitly. Set your password and enrol an authenticator app (required). This link expires in 72 hours.`,
    { link: { href: link, label: reset ? "Reset sign-in" : "Accept invitation" } },
  );
  return { delivered: mail.delivered, link: mail.delivered ? undefined : link };
}

adminAdminsRouter.get(
  "/",
  requirePermission("admins.manage"),
  route<AdminRequest>(async (_req, res) => {
    const admins = (await AdminUserModel.find().sort({ createdAt: 1 }).lean()).map((a) => publicAdmin(lean<AdminUser>(a)));
    res.json({ admins });
  }),
);

/** Lightweight list for reviewer pickers (anyone who can assign). */
adminAdminsRouter.get(
  "/reviewers",
  route<AdminRequest>(async (req, res) => {
    if (!req.admin!.permissions.has("applications.assign") && !req.admin!.permissions.has("waitlist.manage")) throw new HttpError(403, "Forbidden", "FORBIDDEN");
    const admins = await AdminUserModel.find({ status: "active" }, { id: 1, name: 1, roleIds: 1 }).lean();
    res.json({ reviewers: admins.map((a) => ({ id: a.id, name: a.name, roleIds: a.roleIds })) });
  }),
);

adminAdminsRouter.post(
  "/invite",
  requirePermission("admins.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ email: z.string().email().max(200), name: z.string().trim().min(2).max(80), roleIds: z.array(z.string().max(40)).min(1).max(10) }).parse(req.body);
    await assertCanGrant(req, body.roleIds);
    const email = body.email.toLowerCase().trim();
    if (await AdminUserModel.exists({ email })) throw new HttpError(409, "An administrator with this email already exists.");
    const now = new Date().toISOString();
    const admin = { id: `adm_${nanoid(12)}`, email, name: body.name, roleIds: body.roleIds, status: "invited", invitedBy: req.admin!.id, createdAt: now, updatedAt: now };
    await AdminUserModel.create(admin);
    const delivery = await issueInvite(admin, false);
    await audit({ actor: actorOf(req), action: "admin.invite", category: "admin", targetType: "admin", targetId: admin.id, after: { email, roleIds: body.roleIds }, req });
    // The link is only returned when email delivery failed, so a super admin can pass it on in person.
    res.status(201).json({ admin: publicAdmin(admin as unknown as AdminUser), emailDelivered: delivery.delivered, inviteLink: delivery.link });
  }),
);

adminAdminsRouter.post(
  "/:id/roles",
  requirePermission("admins.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ roleIds: z.array(z.string().max(40)).min(1).max(10), reason: z.string().trim().min(5).max(500) }).parse(req.body);
    if (req.params.id === req.admin!.id) throw new HttpError(403, "You can't change your own roles.", "ESCALATION");
    const target = lean<AdminUser | null>(await AdminUserModel.findOne({ id: req.params.id }).lean());
    if (!target) throw new HttpError(404, "Administrator not found");
    // Need to hold both the old and the new roles' permissions to change them.
    await assertCanGrant(req, [...new Set([...body.roleIds, ...target.roleIds])]);
    if (target.roleIds.includes("super_admin") && !body.roleIds.includes("super_admin") && (await activeSuperAdmins(target.id)) === 0) {
      throw new HttpError(422, "This is the last super admin.");
    }
    await AdminUserModel.updateOne({ id: target.id }, { $set: { roleIds: body.roleIds, updatedAt: new Date().toISOString() } });
    await audit({ actor: actorOf(req), action: "admin.roles_changed", category: "admin", targetType: "admin", targetId: target.id, before: { roleIds: target.roleIds }, after: { roleIds: body.roleIds }, reason: body.reason, req });
    res.json({ ok: true });
  }),
);

adminAdminsRouter.post(
  "/:id/status",
  requirePermission("admins.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ status: z.enum(["active", "suspended", "revoked"]), reason: z.string().trim().min(5).max(500) }).parse(req.body);
    if (req.params.id === req.admin!.id) throw new HttpError(403, "You can't change your own status.");
    const target = lean<AdminUser | null>(await AdminUserModel.findOne({ id: req.params.id }).lean());
    if (!target) throw new HttpError(404, "Administrator not found");
    await assertCanGrant(req, target.roleIds);
    if (target.status === "revoked") throw new HttpError(422, "Revoked administrators can't be changed. Invite them again.");
    if (body.status === "active" && target.status === "invited") throw new HttpError(422, "Invited administrators become active by accepting the invitation.");
    if (body.status !== "active" && target.roleIds.includes("super_admin") && (await activeSuperAdmins(target.id)) === 0) throw new HttpError(422, "This is the last super admin.");
    await AdminUserModel.updateOne({ id: target.id }, { $set: { status: body.status, updatedAt: new Date().toISOString() }, ...(body.status === "revoked" ? { $unset: { inviteTokenHash: 1 } } : {}) });
    if (body.status !== "active") await revokeSessions(target.id, `admin ${body.status}`);
    await audit({ actor: actorOf(req), action: `admin.${body.status === "active" ? "reactivated" : body.status}`, category: "admin", targetType: "admin", targetId: target.id, before: { status: target.status }, after: { status: body.status }, reason: body.reason, req });
    res.json({ ok: true });
  }),
);

/** Account recovery: clears password + MFA and emails a reset link. Identity is confirmed by the email link and the new MFA enrolment. */
adminAdminsRouter.post(
  "/:id/reset-credentials",
  requirePermission("admins.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = z.object({ reason: z.string().trim().min(10).max(500) }).parse(req.body);
    if (req.params.id === req.admin!.id) throw new HttpError(403, "Use the password page to change your own credentials.");
    const target = lean<AdminUser | null>(await AdminUserModel.findOne({ id: req.params.id }).lean());
    if (!target || target.status === "revoked") throw new HttpError(404, "Administrator not found");
    await assertCanGrant(req, target.roleIds);
    await AdminUserModel.updateOne(
      { id: target.id },
      { $set: { passwordHash: "", mfaEnabled: false, recoveryCodeHashes: [], lastTotpStep: 0, updatedAt: new Date().toISOString() }, $unset: { mfaSecretEnc: 1 } },
    );
    await revokeSessions(target.id, "credentials reset");
    const delivery = await issueInvite(target, true);
    await audit({ actor: actorOf(req), action: "admin.credentials_reset_issued", category: "security", targetType: "admin", targetId: target.id, reason: body.reason, req });
    res.json({ ok: true, emailDelivered: delivery.delivered, inviteLink: delivery.link });
  }),
);

/* ---------- Roles ---------- */

adminAdminsRouter.get(
  "/roles",
  route<AdminRequest>(async (req, res) => {
    if (!req.admin!.permissions.has("roles.manage") && !req.admin!.permissions.has("admins.manage")) throw new HttpError(403, "Forbidden", "FORBIDDEN");
    const roles = (await AdminRoleModel.find().sort({ system: -1, name: 1 }).lean()).map((r) => lean<AdminRole>(r));
    const counts = await AdminUserModel.aggregate([{ $unwind: "$roleIds" }, { $group: { _id: "$roleIds", n: { $sum: 1 } } }]);
    const countBy = new Map((counts as { _id: string; n: number }[]).map((c) => [c._id, c.n]));
    res.json({ roles: roles.map((r) => ({ ...r, members: countBy.get(r.id) || 0 })), permissions: PERMISSIONS });
  }),
);

const roleBody = z.object({
  name: z.string().trim().min(3).max(60),
  description: z.string().trim().max(300).optional(),
  permissions: z.array(z.string().max(60)).max(ALL_PERMISSIONS.length),
  scope: z.enum(["all", "assigned"]).default("all"),
});

function checkPermissionsGrantable(req: AdminRequest, permissions: string[]) {
  const unknown = permissions.filter((p) => !isPermission(p));
  if (unknown.length) throw new HttpError(400, `Unknown permissions: ${unknown.join(", ")}`);
  const beyond = permissions.filter((p) => isPermission(p) && !req.admin!.permissions.has(p));
  if (beyond.length) throw new HttpError(403, `You can't grant permissions you don't have: ${beyond.join(", ")}`, "ESCALATION");
}

adminAdminsRouter.post(
  "/roles",
  requirePermission("roles.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = roleBody.parse(req.body);
    checkPermissionsGrantable(req, body.permissions);
    const now = new Date().toISOString();
    const role = { id: `role_${nanoid(8)}`, ...body, system: false, createdAt: now, updatedAt: now };
    await AdminRoleModel.create(role);
    await audit({ actor: actorOf(req), action: "role.create", category: "admin", targetType: "role", targetId: role.id, after: role, req });
    res.status(201).json({ role });
  }),
);

adminAdminsRouter.put(
  "/roles/:id",
  requirePermission("roles.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const body = roleBody.parse(req.body);
    const role = lean<AdminRole | null>(await AdminRoleModel.findOne({ id: req.params.id }).lean());
    if (!role) throw new HttpError(404, "Role not found");
    if (role.system) throw new HttpError(422, "Built-in roles can't be edited. Create a custom role instead.");
    if (req.admin!.roleIds.includes(role.id)) throw new HttpError(403, "You can't edit a role you hold.", "ESCALATION");
    checkPermissionsGrantable(req, [...body.permissions, ...role.permissions.filter(isPermission)]);
    await AdminRoleModel.updateOne({ id: role.id }, { $set: { ...body, updatedAt: new Date().toISOString() } });
    await audit({ actor: actorOf(req), action: "role.update", category: "admin", targetType: "role", targetId: role.id, before: role, after: body, req });
    res.json({ ok: true });
  }),
);

adminAdminsRouter.delete(
  "/roles/:id",
  requirePermission("roles.manage"),
  requireStepUp,
  route<AdminRequest>(async (req, res) => {
    const role = lean<AdminRole | null>(await AdminRoleModel.findOne({ id: req.params.id }).lean());
    if (!role) throw new HttpError(404, "Role not found");
    if (role.system) throw new HttpError(422, "Built-in roles can't be deleted.");
    if (await AdminUserModel.exists({ roleIds: role.id })) throw new HttpError(422, "Remove this role from every administrator first.");
    await AdminRoleModel.deleteOne({ id: role.id });
    await audit({ actor: actorOf(req), action: "role.delete", category: "admin", targetType: "role", targetId: role.id, before: role, req });
    res.json({ ok: true });
  }),
);
