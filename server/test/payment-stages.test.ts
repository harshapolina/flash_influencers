import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { call, dbModels, registerUser, startApp, stopApp } from "./helpers.js";

describe("three-part payment: Shoot done, confirm, content", () => {
  before(startApp);
  after(stopApp);

  test("confirming the shoot holds 40% and releases the token share; approval pays the last 40%", async () => {
    const brand = await registerUser("brand");
    const creator = await registerUser("creator");
    await dbModels.UserModel.updateMany({ id: { $in: [brand.userId, creator.userId] } }, { $set: { applicationStatus: "approved", accountStatus: "active" } });
    const profile = await dbModels.CreatorModel.findOne({ userId: creator.userId }).lean<{ id: number }>();
    const id = `ORB-S${Date.now().toString(36).toUpperCase()}`;
    const now = new Date().toISOString();
    await dbModels.BookingModel.create({
      id, brandUserId: brand.userId, brandName: "Test brand", creatorId: profile!.id, creatorUserId: creator.userId, creatorName: "Test creator",
      bookingType: "instant", deliverable: "Reel", date: "2026-12-20", time: "11:00", location: "Hyderabad", status: "pending",
      contentPlan: "brand", price: 10800, creatorFee: 10000, listPrice: 10000, brandFeeRate: 0.08, commissionRate: 0.15,
      payments: [{ id: "p1", kind: "token", amount: 2160, label: "Booking token", at: now, method: "demo" }],
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(), createdAt: now,
    });
    const as = (who: { token: string }) => ({
      get: async () => (await call("GET", `/api/bookings/${id}`, { token: who.token })).body.booking,
      post: (path: string, body?: unknown) => call("POST", `/api/bookings/${id}${path}`, { token: who.token, body }),
    });
    const b = as(brand);
    const c = as(creator);
    assert.equal((await call("PATCH", `/api/bookings/${id}`, { token: creator.token, body: { status: "accepted" } })).status, 200);

    // The brand reads its code out; only the creator types one.
    const typeBrandCode = async () => {
      const code = (await b.get()).handshake.myCode;
      assert.match(code, /^\d{6}$/);
      assert.equal((await c.get()).handshake.myCode, "");
      assert.equal((await b.post("/handshake", { code })).status, 400);
      return c.post("/handshake", { code });
    };
    assert.equal((await typeBrandCode()).body.booking.status, "in_progress");
    const due = new Date(Date.now() + 24 * 3600_000).toISOString();
    const marked = await c.post("/shoot-done", { dueAt: due });
    assert.equal(marked.status, 200, JSON.stringify(marked.body));
    assert.equal(marked.body.booking.contentDueAt, due);
    assert.equal(marked.body.booking.money.paid, 2160);
    // Only the brand can confirm without a code; the creator confirms by typing the brand's end code.
    assert.equal((await c.post("/confirm-shoot")).status, 403);
    assert.equal(marked.body.booking.handshake.phase, "end");
    const confirmed = await typeBrandCode();
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    const wrapped = confirmed.body.booking;
    assert.equal(wrapped.status, "in_progress");
    assert.ok(wrapped.shotAt);
    assert.equal(wrapped.contentPlan, "brand");
    assert.equal(wrapped.money.paid, 6480);
    assert.equal(wrapped.money.paidOut, 1700);

    const sent = await c.post("/deliver", { link: "https://drive.example/video" });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.booking.status, "delivered");
    const done = await b.post("/approve");
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.body.booking.status, "completed");
    assert.equal(done.body.booking.money.paid, 10800);
    assert.equal(done.body.booking.money.paidOut, 8500);
  });
});
