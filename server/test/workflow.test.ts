import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { PNG_1x1, adminSession, call, dbModels, models, registerUser, startApp, stopApp, verifyEmail, type TestAdmin } from "./helpers.js";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");
const PDF_WITH_JS = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog /Names << /JavaScript 2 0 R >> >> endobj\n%%EOF\n");
const EXE = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200, 1)]);

async function appOf(userId: string) {
  return (await models.ApplicationModel.findOne({ userId }).lean())!;
}

async function upload(token: string, type: string, raw: Buffer, contentType: string) {
  return call("POST", `/api/account/documents?type=${type}`, { token, raw, contentType });
}

/** Brand with every mandatory requirement met and a verified registration certificate. */
async function readyBrand(admin: TestAdmin) {
  const brand = await registerUser("brand");
  await verifyEmail(brand.userId);
  const up = await upload(brand.token, "business_registration", PDF, "application/pdf");
  assert.equal(up.status, 201, JSON.stringify(up.body));
  const doc = up.body.document;
  const stored = await models.UserDocumentModel.findOne({ id: doc.id }).lean();
  const v = await call("POST", `/api/admin/documents/${doc.id}/verify`, { token: admin.token, body: { expectedRev: stored!.rev } });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return brand;
}

async function startReview(admin: TestAdmin, userId: string) {
  const app = await appOf(userId);
  const r = await call("POST", `/api/admin/applications/${app.id}/start-review`, { token: admin.token, body: { expectedVersion: app.version } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return appOf(userId);
}

describe("approval workflow", () => {
  let root: TestAdmin;
  before(async () => {
    await startApp();
    root = await adminSession(["super_admin"]);
  });
  after(stopApp);

  test("documents: type is sniffed from bytes; executables and PDFs with scripts are refused", async () => {
    const brand = await registerUser("brand");
    const exe = await upload(brand.token, "business_registration", EXE, "application/pdf");
    assert.ok(exe.status >= 400 && exe.status < 500, `exe accepted: ${exe.status}`);
    const js = await upload(brand.token, "business_registration", PDF_WITH_JS, "application/pdf");
    assert.ok(js.status >= 400 && js.status < 500, `scripted pdf accepted: ${js.status}`);
    const png = await upload(brand.token, "company_logo", PNG_1x1, "application/pdf");
    if (png.status === 201) assert.equal(png.body.document.mimeType, "image/png");
  });

  test("documents are encrypted at rest and only served through short-lived signed links", async () => {
    const brand = await registerUser("brand");
    const up = await upload(brand.token, "business_registration", PDF, "application/pdf");
    assert.equal(up.status, 201, JSON.stringify(up.body));
    const stored = await models.UserDocumentModel.findOne({ id: up.body.document.id }).lean();
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const onDisk = readFileSync(path.join(process.env.DOCUMENT_STORAGE_DIR!, `${stored!.storageKey}.bin`));
    assert.equal(onDisk.includes(Buffer.from("%PDF")), false, "file is not stored in plaintext");
    const link = await call("POST", `/api/admin/documents/${stored!.id}/link`, { token: root.token, body: { disposition: "inline" } });
    assert.equal(link.status, 200, JSON.stringify(link.body));
    const file = await fetch(`${(await import("./helpers.js")).baseUrl}${link.body.url}`);
    assert.equal(file.status, 200);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), PDF);
    // Change a character well inside the signature: the last base64 character can carry only padding bits.
    const url: string = link.body.url;
    const at = url.length - 10;
    const forged = `${url.slice(0, at)}${url[at] === "A" ? "B" : "A"}${url.slice(at + 1)}`;
    const tampered = await fetch(`${(await import("./helpers.js")).baseUrl}${forged}`);
    assert.notEqual(tampered.status, 200);
    const viewed = await models.AuditLogModel.findOne({ action: "document.view", targetId: stored!.id }).lean();
    assert.ok(viewed, "document view audited");
  });

  test("approval is blocked while mandatory requirements are missing", async () => {
    const brand = await registerUser("brand");
    const app = await startReview(root, brand.userId);
    const r = await call("POST", `/api/admin/applications/${app.id}/approve`, { token: root.token, body: { expectedVersion: app.version } });
    assert.equal(r.status, 422, JSON.stringify(r.body));
    const user = await dbModels.UserModel.findOne({ id: brand.userId }).lean();
    assert.equal(user!.accountStatus, "restricted");
  });

  test("full approval activates the account and opens the marketplace", async () => {
    const brand = await readyBrand(root);
    const app = await startReview(root, brand.userId);
    const r = await call("POST", `/api/admin/applications/${app.id}/approve`, { token: root.token, body: { expectedVersion: app.version, note: "All good" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const me = await call("GET", "/api/auth/me", { token: brand.token });
    assert.equal(me.body.user.applicationStatus, "approved");
    assert.equal(me.body.user.accountStatus, "active");
    const search = await call("GET", "/api/creators", { token: brand.token });
    assert.equal(search.status, 200);
    const note = await dbModels.NotificationModel.findOne({ userId: brand.userId, kind: "account_update" }).lean();
    assert.ok(note, "user notified of the decision");
  });

  test("two reviewers deciding the same version: exactly one wins", async () => {
    const brand = await readyBrand(root);
    const app = await startReview(root, brand.userId);
    const other = await adminSession(["super_admin"]);
    const [a, b] = await Promise.all([
      call("POST", `/api/admin/applications/${app.id}/approve`, { token: root.token, body: { expectedVersion: app.version } }),
      call("POST", `/api/admin/applications/${app.id}/reject`, { token: other.token, body: { expectedVersion: app.version, reason: "Conflicting decision" } }),
    ]);
    const statuses = [a.status, b.status].sort();
    assert.deepEqual(statuses, [200, 409], `${a.status} ${JSON.stringify(a.body)} / ${b.status} ${JSON.stringify(b.body)}`);
  });

  test("rejection requires a reason and records it", async () => {
    const brand = await registerUser("brand");
    const app = await startReview(root, brand.userId);
    const noReason = await call("POST", `/api/admin/applications/${app.id}/reject`, { token: root.token, body: { expectedVersion: app.version } });
    assert.equal(noReason.status, 400);
    const ok = await call("POST", `/api/admin/applications/${app.id}/reject`, { token: root.token, body: { expectedVersion: app.version, reason: "Business could not be verified", userMessage: "We couldn't verify your business." } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const status = await call("GET", "/api/account/status", { token: brand.token });
    assert.equal(status.body.applicationStatus, "rejected");
    assert.equal(status.body.application.reason, "We couldn't verify your business.");
    const audited = await models.AuditLogModel.findOne({ action: "application.reject", targetId: brand.userId }).lean();
    assert.equal(audited?.reason, "Business could not be verified");
  });

  test("request info → user resubmits → back in the queue", async () => {
    const brand = await registerUser("brand");
    const app = await startReview(root, brand.userId);
    const r = await call("POST", `/api/admin/applications/${app.id}/request-info`, { token: root.token, body: { expectedVersion: app.version, message: "Please upload your GST certificate", items: ["GST certificate"] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const resub = await call("POST", "/api/account/application/resubmit", { token: brand.token });
    assert.equal(resub.status, 200, JSON.stringify(resub.body));
    assert.equal(resub.body.applicationStatus, "pending_review");
  });

  test("high-risk override needs a second administrator (maker-checker)", async () => {
    const brand = await registerUser("brand");
    await verifyEmail(brand.userId);
    const app = await startReview(root, brand.userId);
    await root.stepUp();
    const req = await call("POST", `/api/admin/applications/${app.id}/approve`, {
      token: root.token,
      body: { expectedVersion: app.version, override: { requirementKeys: ["brand.business_registration"], reason: "Registration verified by phone with the registrar" } },
    });
    assert.equal(req.status, 202, JSON.stringify(req.body));
    const pending = req.body.pendingOverrideId;
    const self = await call("POST", `/api/admin/applications/overrides/${pending}/decide`, { token: root.token, body: { decision: "approve", reason: "Approving my own", expectedVersion: app.version } });
    assert.equal(self.status, 403);
    const checker = await adminSession(["super_admin"]);
    await checker.stepUp();
    const decided = await call("POST", `/api/admin/applications/overrides/${pending}/decide`, { token: checker.token, body: { decision: "approve", reason: "Checked the registrar record", expectedVersion: (await appOf(brand.userId)).version } });
    assert.equal(decided.status, 200, JSON.stringify(decided.body));
    const user = await dbModels.UserModel.findOne({ id: brand.userId }).lean();
    assert.equal(user!.applicationStatus, "approved");
  });

  test("suspension keeps the user signed in but removes discovery; block ends the session", async () => {
    const brand = await readyBrand(root);
    const app = await startReview(root, brand.userId);
    await call("POST", `/api/admin/applications/${app.id}/approve`, { token: root.token, body: { expectedVersion: app.version } });
    const s = await call("POST", `/api/admin/users/${brand.userId}/account`, { token: root.token, body: { action: "suspend", reason: "Payment dispute investigation" } });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal((await call("GET", "/api/creators", { token: brand.token })).status, 403);
    assert.equal((await call("GET", "/api/auth/me", { token: brand.token })).status, 200);
    await root.stepUp();
    const b = await call("POST", `/api/admin/users/${brand.userId}/account`, { token: root.token, body: { action: "block", reason: "Confirmed fraud" } });
    assert.equal(b.status, 200, JSON.stringify(b.body));
    // Blocking bumps the token version, so the old session is rejected outright.
    assert.ok([401, 403].includes((await call("GET", "/api/auth/me", { token: brand.token })).status));
  });
});

describe("waitlist and capacity", () => {
  let root: TestAdmin;
  before(async () => {
    await startApp();
    root = await adminSession(["super_admin"]);
  });
  after(stopApp);

  test("concurrent approvals never exceed capacity", async () => {
    const { setPolicy, DEFAULT_POLICY } = await import("../src/services/capacity.js");
    await setPolicy({ ...DEFAULT_POLICY, roleCapacity: { creator: null, brand: 1 } });
    const brands = await Promise.all([readyBrand(root), readyBrand(root), readyBrand(root)]);
    const apps = await Promise.all(brands.map((b) => startReview(root, b.userId)));
    const results = await Promise.all(apps.map((a) => call("POST", `/api/admin/applications/${a.id}/approve`, { token: root.token, body: { expectedVersion: a.version } })));
    const ok = results.filter((r) => r.status === 200).length;
    assert.equal(ok, 1, results.map((r) => `${r.status}:${r.body.code || ""}`).join(","));
    assert.ok(results.filter((r) => r.status !== 200).every((r) => r.body.code === "CAPACITY_REACHED"));
    const active = await dbModels.UserModel.countDocuments({ role: "brand", accountStatus: "active" });
    assert.equal(active, 1);
  });

  test("waitlisted user sees their reason and queue position, can't use the marketplace, and can be admitted", async () => {
    const { setPolicy, DEFAULT_POLICY } = await import("../src/services/capacity.js");
    await setPolicy({ ...DEFAULT_POLICY, roleCapacity: { creator: null, brand: null } });
    const brand = await readyBrand(root);
    const app = await startReview(root, brand.userId);
    const w = await call("POST", `/api/admin/applications/${app.id}/waitlist`, { token: root.token, body: { expectedVersion: app.version, reason: "capacity" } });
    assert.equal(w.status, 200, JSON.stringify(w.body));
    const status = await call("GET", "/api/account/status", { token: brand.token });
    assert.equal(status.body.applicationStatus, "waitlisted");
    assert.equal(status.body.waitlist.reason, "Platform capacity reached");
    assert.ok(status.body.waitlist.queue.position >= 1);
    assert.equal((await call("GET", "/api/creators", { token: brand.token })).status, 403);
    const entry = await models.WaitlistEntryModel.findOne({ userId: brand.userId, status: "waiting" }).lean();
    const admit = await call("POST", `/api/admin/waitlist/${entry!.id}/admit`, { token: root.token, body: {} });
    assert.equal(admit.status, 200, JSON.stringify(admit.body));
    assert.equal((await call("GET", "/api/creators", { token: brand.token })).status, 200);
  });

  test("a user can only hold one open waitlist entry", async () => {
    const brand = await registerUser("brand");
    const now = new Date().toISOString();
    const base = { userId: brand.userId, role: "brand", reason: "capacity", status: "waiting", priority: 0, enteredAt: now };
    await models.WaitlistEntryModel.create({ id: `wl_a_${Date.now()}`, ...base });
    await assert.rejects(models.WaitlistEntryModel.create({ id: `wl_b_${Date.now()}`, ...base }));
  });
});
