import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { adminCrypto, adminSession, baseUrl, call, dbModels, registerUser, startApp, stopApp } from "./helpers.js";

/** Requests as the Orbitly Android/iOS app shell sends them. */
const appHeaders = (origin = "http://localhost") => ({
  Origin: origin,
  "X-Orbitly-Admin": "1",
  "X-Orbitly-Admin-Client": "app",
  "Content-Type": "application/json",
});

async function post(url: string, body: unknown, headers: Record<string, string>) {
  const r = await fetch(baseUrl + url, { method: "POST", headers, body: JSON.stringify(body ?? {}) });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> };
}

async function appSignIn(email: string, secret: string, origin?: string) {
  const login = await post("/api/admin/auth/login", { email, password: "Correct-Horse-Battery-9" }, appHeaders(origin));
  assert.equal(login.status, 200);
  const code = adminCrypto.totpAt(secret, adminCrypto.currentStep());
  return post("/api/admin/auth/mfa/verify", { mfaToken: login.body.mfaToken, code }, appHeaders(origin));
}

describe("admin console inside the app", () => {
  before(startApp);
  after(stopApp);

  test("the app shell gets a refresh token it can rotate and sign out with", async () => {
    const a = await adminSession(["super_admin"]);
    const signIn = await appSignIn(a.email, a.secret);
    assert.equal(signIn.status, 200);
    const first = signIn.body.refreshToken as string;
    assert.equal(typeof first, "string");

    const r1 = await post("/api/admin/auth/refresh", { refreshToken: first }, appHeaders());
    assert.equal(r1.status, 200);
    const second = r1.body.refreshToken as string;
    assert.ok(second && second !== first, "refresh token rotates");
    const me = await call("GET", "/api/admin/auth/me", { token: r1.body.accessToken });
    assert.equal(me.status, 200);

    // An already-rotated token is refused (and ends the session).
    const reuse = await post("/api/admin/auth/refresh", { refreshToken: first }, appHeaders());
    assert.equal(reuse.status, 401);
  });

  test("sign out ends the app session", async () => {
    const a = await adminSession(["super_admin"]);
    const signIn = await appSignIn(a.email, a.secret);
    const token = signIn.body.refreshToken as string;
    const out = await post("/api/admin/auth/logout", { refreshToken: token }, appHeaders());
    assert.equal(out.status, 200);
    const again = await post("/api/admin/auth/refresh", { refreshToken: token }, appHeaders());
    assert.equal(again.status, 401);
  });

  test("a web page on another origin never gets or uses a body refresh token", async () => {
    const a = await adminSession(["super_admin"]);
    const evil = await appSignIn(a.email, a.secret, "http://evil.example");
    assert.equal(evil.status, 200);
    assert.equal(evil.body.refreshToken, undefined);

    const real = await appSignIn(a.email, a.secret);
    const stolen = await post("/api/admin/auth/refresh", { refreshToken: real.body.refreshToken }, appHeaders("http://evil.example"));
    assert.equal(stolen.status, 401);
  });
});

describe("booking issues", () => {
  before(startApp);
  after(stopApp);

  async function disputedBooking() {
    const brand = await registerUser("brand");
    const creator = await registerUser("creator");
    const id = `ORB-T${Date.now().toString(36).toUpperCase()}`;
    const now = new Date().toISOString();
    await dbModels.BookingModel.create({
      id,
      brandUserId: brand.userId,
      brandName: "Test brand",
      creatorId: 1,
      creatorUserId: creator.userId,
      creatorName: "Test creator",
      bookingType: "instant",
      status: "disputed",
      statusBeforeDispute: "in_progress",
      price: 10000,
      creatorFee: 9500,
      listPrice: 9500,
      payments: [{ id: "p1", kind: "token", amount: 2000, label: "Booking token", at: now, method: "demo" }],
      dispute: { by: "brand", reason: "Creator left halfway through the shoot", at: now },
      createdAt: now,
    });
    return { id, brand, creator };
  }

  test("an admin with bookings.manage refunds the brand, with a reason, and it is audited", async () => {
    const root = await adminSession(["super_admin"]);
    const { id } = await disputedBooking();

    const noReason = await call("POST", `/api/admin/bookings/${id}/resolve`, { token: root.token, body: { outcome: "refund", reason: "" } });
    assert.equal(noReason.status, 400);

    const r = await call("POST", `/api/admin/bookings/${id}/resolve`, { token: root.token, body: { outcome: "refund", reason: "Brand showed the creator left early" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const saved = await dbModels.BookingModel.findOne({ id }).lean<Record<string, any>>();
    assert.equal(saved!.status, "refunded");
    assert.equal(saved!.dispute.resolution, "Refunded to brand");
    assert.ok(saved!.payments.some((p: { kind: string; amount: number }) => p.kind === "refund" && p.amount === 2000));

    const audit = await call("GET", `/api/admin/audit?action=booking.dispute_refunded`, { token: root.token });
    assert.equal(audit.status, 200);
    assert.ok(JSON.stringify(audit.body).includes(id));

    const twice = await call("POST", `/api/admin/bookings/${id}/resolve`, { token: root.token, body: { outcome: "release", reason: "Trying to decide again" } });
    assert.equal(twice.status, 409);
  });

  test("read-only admins can see issues but not decide them", async () => {
    const viewer = await adminSession(["read_only_admin"]);
    const { id } = await disputedBooking();
    const list = await call("GET", "/api/admin/bookings?status=disputed", { token: viewer.token });
    assert.equal(list.status, 200);
    assert.ok(list.body.bookings.some((b: { id: string }) => b.id === id));
    const r = await call("POST", `/api/admin/bookings/${id}/resolve`, { token: viewer.token, body: { outcome: "release", reason: "Not allowed to do this" } });
    assert.equal(r.status, 403);
  });
});
