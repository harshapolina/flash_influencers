import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { adminSession, call, dbModels, models, mongoose, registerUser, startApp, stopApp, type TestAdmin } from "./helpers.js";

describe("audit log", () => {
  let root: TestAdmin;
  before(async () => {
    await startApp();
    root = await adminSession(["super_admin"]);
  });
  after(stopApp);

  test("records can't be updated or deleted through the model", async () => {
    await registerUser("brand");
    await assert.rejects(models.AuditLogModel.updateOne({}, { $set: { action: "x" } }), /append-only/);
    await assert.rejects(models.AuditLogModel.deleteOne({}), /append-only/);
    await assert.rejects(models.AuditLogModel.findOneAndUpdate({}, { $set: { action: "x" } }), /append-only/);
  });

  test("chain verifies clean, then detects a record altered behind the app's back", async () => {
    const clean = await call("GET", "/api/admin/audit/verify", { token: root.token });
    assert.equal(clean.status, 200);
    assert.equal(clean.body.ok, true, JSON.stringify(clean.body.problems));
    assert.ok(clean.body.checked > 0);
    // Simulate a database-level tamper (bypassing the model's guards).
    await mongoose.connection.collection(models.AuditLogModel.collection.name).updateOne({ seq: 1 }, { $set: { reason: "edited" } });
    const tampered = await call("GET", "/api/admin/audit/verify", { token: root.token });
    assert.equal(tampered.body.ok, false);
  });

  test("audit entries never contain passwords or tokens", async () => {
    await registerUser("creator");
    const all = await models.AuditLogModel.find().lean();
    const text = JSON.stringify(all);
    assert.equal(/Correct-Horse-Battery-9/.test(text), false);
    assert.equal(/"password"\s*:/.test(text), false);
  });
});

describe("dashboard figures reconcile with the user list", () => {
  let root: TestAdmin;
  before(async () => {
    await startApp();
    root = await adminSession(["super_admin"]);
    await registerUser("brand");
    await registerUser("brand", { city: "Pune" });
    await registerUser("creator");
    await registerUser("creator", { onboard: false });
    const c = await registerUser("creator", { city: "Pune" });
    await dbModels.UserModel.updateOne({ id: c.userId }, { $set: { accountStatus: "suspended", applicationStatus: "approved" } });
  });
  after(stopApp);

  test("every segment count equals the matching filtered user list total", async () => {
    const dash = await call("GET", "/api/admin/dashboard", { token: root.token });
    assert.equal(dash.status, 200, JSON.stringify(dash.body));
    assert.equal(dash.body.users.all.total, 5);
    assert.equal(dash.body.users.brands.total, 2);
    assert.equal(dash.body.users.creators.total, 3);
    for (const [segment, value] of Object.entries(dash.body.users as Record<string, { total: number }>)) {
      const list = await call("GET", `/api/admin/users?segment=${segment}&pageSize=1`, { token: root.token });
      assert.equal(list.status, 200, segment);
      assert.equal(list.body.total, value.total, `segment ${segment}`);
    }
  });

  test("filters apply to the dashboard and list identically", async () => {
    const dash = await call("GET", "/api/admin/dashboard?city=pune&role=creator", { token: root.token });
    const list = await call("GET", "/api/admin/users?city=pune&role=creator&pageSize=1", { token: root.token });
    assert.equal(dash.body.users.all.total, list.body.total);
    assert.equal(list.body.total, 1);
  });

  test("payment metrics are reported as unavailable rather than invented", async () => {
    const dash = await call("GET", "/api/admin/dashboard", { token: root.token });
    for (const key of ["successfulTransactions", "failedTransactions", "pendingPayments"]) {
      assert.equal(dash.body.operations[key].value, null, key);
      assert.ok(dash.body.operations[key].unavailableReason, key);
    }
  });
});
