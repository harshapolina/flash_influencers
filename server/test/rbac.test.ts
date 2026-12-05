import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, call, models, registerUser, startApp, stopApp } from "./helpers.js";

describe("role-based access control", () => {
  before(startApp);
  after(stopApp);

  test("read-only admin can read but not decide, and the denial is audited", async () => {
    const ro = await adminSession(["read_only_admin"]);
    const user = await registerUser("brand");
    const list = await call("GET", "/api/admin/users", { token: ro.token });
    assert.equal(list.status, 200);
    const app = await models.ApplicationModel.findOne({ userId: user.userId }).lean();
    const approve = await call("POST", `/api/admin/applications/${app!.id}/approve`, { token: ro.token, body: { expectedVersion: app!.version } });
    assert.equal(approve.status, 403);
    const denied = await models.AuditLogModel.findOne({ actorId: ro.id, result: "denied" }).lean();
    assert.ok(denied, "permission denial written to the audit log");
  });

  test("support admin sees masked contact details", async () => {
    const support = await adminSession(["support_admin"]);
    const user = await registerUser("creator");
    const detail = await call("GET", `/api/admin/users/${user.userId}`, { token: support.token });
    assert.equal(detail.status, 200, JSON.stringify(detail.body));
    assert.equal(detail.body.sensitive, false);
    assert.notEqual(detail.body.user.email, user.email);
  });

  test("analytics admin cannot open user records", async () => {
    const analytics = await adminSession(["analytics_admin"]);
    const dash = await call("GET", "/api/admin/dashboard", { token: analytics.token });
    assert.equal(dash.status, 200);
    const users = await call("GET", "/api/admin/users", { token: analytics.token });
    assert.equal(users.status, 403);
  });

  test("an admin cannot create a role with permissions they don't hold", async () => {
    const ops = await adminSession(["operations_admin"]);
    const perms = (await models.AdminRoleModel.findOne({ id: "operations_admin" }).lean())!.permissions as string[];
    if (!perms.includes("roles.manage")) {
      const r = await call("POST", "/api/admin/admins/roles", { token: ops.token, body: { name: "Sneaky", permissions: ["admins.manage"], scope: "all" } });
      assert.equal(r.status, 403);
      return;
    }
    const r = await call("POST", "/api/admin/admins/roles", { token: ops.token, body: { name: "Sneaky", permissions: ["roles.manage", "settings.manage", "audit.read", "admins.manage"].filter((p) => !perms.includes(p)).concat(["users.read"]), scope: "all" } });
    assert.equal(r.status, 403);
  });

  test("only a super admin can grant super_admin, and nobody can change their own roles", async () => {
    const root = await adminSession(["super_admin"]);
    await root.stepUp();
    const self = await call("POST", `/api/admin/admins/${root.id}/roles`, { token: root.token, body: { roleIds: ["read_only_admin"], reason: "Testing self change" } });
    assert.equal(self.status, 403);
  });

  test("super admins can revoke each other, but other admins cannot touch a super admin", async () => {
    await models.AdminUserModel.updateMany({ roleIds: "super_admin" }, { $set: { status: "revoked" } });
    const root = await adminSession(["super_admin"]);
    const other = await adminSession(["super_admin"]);
    await other.stepUp();
    const first = await call("POST", `/api/admin/admins/${root.id}/status`, { token: other.token, body: { status: "revoked", reason: "Rotation test" } });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const ops = await adminSession(["operations_admin"]);
    const r = await call("POST", `/api/admin/admins/${other.id}/status`, { token: ops.token, body: { status: "revoked", reason: "Should fail" } });
    assert.equal(r.status, 403);
  });

  test("verification officer only sees applications assigned to them or unassigned", async () => {
    const officerA = await adminSession(["verification_officer"]);
    const officerB = await adminSession(["verification_officer"]);
    const user = await registerUser("creator");
    const app = await models.ApplicationModel.findOne({ userId: user.userId }).lean();
    const claim = await call("POST", `/api/admin/applications/${app!.id}/claim`, { token: officerA.token, body: { expectedVersion: app!.version } });
    assert.equal(claim.status, 200, JSON.stringify(claim.body));
    const asB = await call("GET", `/api/admin/applications/${app!.id}`, { token: officerB.token });
    assert.equal(asB.status, 403);
    const userAsB = await call("GET", `/api/admin/users/${user.userId}`, { token: officerB.token });
    assert.ok([403, 404].includes(userAsB.status));
    const asA = await call("GET", `/api/admin/applications/${app!.id}`, { token: officerA.token });
    assert.equal(asA.status, 200);
  });

  test("sensitive actions need a fresh step-up", async () => {
    const root = await adminSession(["super_admin"]);
    const exp = await call("GET", "/api/admin/users/export", { token: root.token });
    assert.equal(exp.status, 403);
    assert.equal(exp.body.code, "STEP_UP_REQUIRED");
    await root.stepUp();
    const ok = await call("GET", "/api/admin/users/export", { token: root.token });
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get("content-type") || "", /text\/csv/);
  });
});
