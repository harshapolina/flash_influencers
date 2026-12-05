import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { adminCrypto, adminSession, call, models, startApp, stopApp } from "./helpers.js";

describe("admin authentication", () => {
  before(startApp);
  after(stopApp);

  test("admin API rejects requests without a session", async () => {
    const r = await call("GET", "/api/admin/dashboard");
    assert.equal(r.status, 401);
    assert.equal(r.body.code, "ADMIN_AUTH");
  });

  test("a user-app token is not accepted by the admin API", async () => {
    const reg = await call("POST", "/api/auth/register", { body: { name: "Mallory", email: `m${Date.now()}@example.test`, password: "Correct-Horse-Battery-9", role: "brand" } });
    const r = await call("GET", "/api/admin/dashboard", { token: reg.body.token });
    assert.equal(r.status, 401);
  });

  test("password alone does not grant access: the MFA token is not an access token", async () => {
    const a = await adminSession(["super_admin"]);
    const login = await call("POST", "/api/admin/auth/login", { body: { email: a.email, password: "Correct-Horse-Battery-9" } });
    assert.equal(login.status, 200);
    const r = await call("GET", "/api/admin/dashboard", { token: login.body.mfaToken });
    assert.equal(r.status, 401);
  });

  test("a TOTP code cannot be replayed", async () => {
    const a = await adminSession(["super_admin"]);
    const code = adminCrypto.totpAt(a.secret, adminCrypto.currentStep() + 1);
    const first = await call("POST", "/api/admin/auth/step-up", { token: a.token, body: { code } });
    assert.equal(first.status, 200);
    const replay = await call("POST", "/api/admin/auth/step-up", { token: a.token, body: { code } });
    assert.equal(replay.status, 401);
  });

  test("account locks after repeated wrong passwords, even for the right password", async () => {
    const a = await adminSession(["read_only_admin"]);
    for (let i = 0; i < 5; i++) {
      const r = await call("POST", "/api/admin/auth/login", { body: { email: a.email, password: "wrong-password-123" } });
      assert.equal(r.status, 401);
    }
    const locked = await call("POST", "/api/admin/auth/login", { body: { email: a.email, password: "Correct-Horse-Battery-9" } });
    assert.equal(locked.status, 429);
  });

  test("unknown email and wrong password give the same response", async () => {
    const r1 = await call("POST", "/api/admin/auth/login", { body: { email: "nobody@example.test", password: "whatever-password-1" } });
    const a = await adminSession(["read_only_admin"]);
    const r2 = await call("POST", "/api/admin/auth/login", { body: { email: a.email, password: "whatever-password-1" } });
    assert.equal(r1.status, r2.status);
    assert.deepEqual(r1.body, r2.body);
  });

  test("refresh needs the CSRF header, rotates the token, and detects reuse", async () => {
    const a = await adminSession(["super_admin"]);
    const noHeader = await call("POST", "/api/admin/auth/refresh", { cookie: a.cookie, admin: false });
    assert.equal(noHeader.status, 403);
    const r1 = await call("POST", "/api/admin/auth/refresh", { cookie: a.cookie });
    assert.equal(r1.status, 200);
    const rotated = (r1.headers.get("set-cookie") || "").split(";")[0];
    assert.notEqual(rotated, a.cookie);
    // Replaying the old refresh token revokes the whole session.
    const reuse = await call("POST", "/api/admin/auth/refresh", { cookie: a.cookie });
    assert.equal(reuse.status, 401);
    const after = await call("POST", "/api/admin/auth/refresh", { cookie: rotated });
    assert.equal(after.status, 401);
    const me = await call("GET", "/api/admin/auth/me", { token: r1.body.accessToken });
    assert.equal(me.status, 401);
  });

  test("refresh cookie is HttpOnly, Secure-capable and SameSite=Strict on the auth path", async () => {
    const a = await adminSession(["super_admin"]);
    const r = await call("POST", "/api/admin/auth/refresh", { cookie: a.cookie });
    const header = r.headers.get("set-cookie") || "";
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=Strict/i);
    assert.match(header, /Path=\/api\/admin\/auth/i);
  });

  test("revoked admins lose access on their next request", async () => {
    const root = await adminSession(["super_admin"]);
    const victim = await adminSession(["support_admin"]);
    await root.stepUp();
    const r = await call("POST", `/api/admin/admins/${victim.id}/status`, { token: root.token, body: { status: "revoked", reason: "Left the company" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const me = await call("GET", "/api/admin/auth/me", { token: victim.token });
    assert.equal(me.status, 401);
  });

  test("sign out everywhere ends the session", async () => {
    const a = await adminSession(["super_admin"]);
    const r = await call("POST", "/api/admin/auth/sessions/revoke-all", { token: a.token, body: { keepCurrent: false } });
    assert.equal(r.status, 200);
    const me = await call("GET", "/api/admin/auth/me", { token: a.token });
    assert.equal(me.status, 401);
  });

  test("invitation flow: one-time token, strong password policy, MFA required on first login", async () => {
    const root = await adminSession(["super_admin"]);
    await root.stepUp();
    const email = `invitee${Date.now()}@example.test`;
    const inv = await call("POST", "/api/admin/admins/invite", { token: root.token, body: { email, name: "New Admin", roleIds: ["support_admin"] } });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    // SMTP isn't configured in tests, so the link comes back for manual delivery.
    const token = decodeURIComponent(String(inv.body.inviteLink).split("#invite=")[1]);
    const weak = await call("POST", "/api/admin/auth/invite/accept", { body: { token, password: "password" } });
    assert.equal(weak.status, 400);
    const ok = await call("POST", "/api/admin/auth/invite/accept", { body: { token, password: "Sturdy-Pass-Phrase-42" } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const again = await call("POST", "/api/admin/auth/invite/accept", { body: { token, password: "Sturdy-Pass-Phrase-43" } });
    assert.notEqual(again.status, 200);
    const login = await call("POST", "/api/admin/auth/login", { body: { email, password: "Sturdy-Pass-Phrase-42" } });
    assert.equal(login.status, 200);
    assert.equal(login.body.mfaSetupRequired, true);
  });

  test("admin secrets never appear in API responses", async () => {
    const root = await adminSession(["super_admin"]);
    const list = await call("GET", "/api/admin/admins", { token: root.token });
    const text = JSON.stringify(list.body);
    for (const field of ["passwordHash", "mfaSecretEnc", "recoveryCodeHashes", "inviteTokenHash"]) assert.equal(text.includes(field), false, field);
    const stored = await models.AdminUserModel.findOne({ id: root.id }).lean();
    assert.ok(stored?.mfaSecretEnc && !String(stored.mfaSecretEnc).includes(root.secret), "TOTP secret is encrypted at rest");
  });
});
