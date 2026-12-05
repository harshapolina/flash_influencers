import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { call, dbModels, registerUser, startApp, stopApp } from "./helpers.js";

describe("price rounds before accepting", () => {
  before(startApp);
  after(stopApp);

  async function pendingRequest() {
    const brand = await registerUser("brand");
    const creator = await registerUser("creator");
    // Both accounts are approved, as they are by the time they can book each other.
    await dbModels.UserModel.updateMany({ id: { $in: [brand.userId, creator.userId] } }, { $set: { applicationStatus: "approved", accountStatus: "active" } });
    const profile = await dbModels.CreatorModel.findOne({ userId: creator.userId }).lean<{ id: number }>();
    assert.ok(profile, "onboarding creates the creator profile");
    const id = `ORB-N${Date.now().toString(36).toUpperCase()}`;
    const now = new Date().toISOString();
    await dbModels.BookingModel.create({
      id,
      brandUserId: brand.userId,
      brandName: "Test brand",
      creatorId: profile!.id,
      creatorUserId: creator.userId,
      creatorName: "Test creator",
      bookingType: "instant",
      deliverable: "Reel",
      date: "2026-12-20",
      time: "11:00",
      location: "Hyderabad",
      status: "pending",
      price: 10500,
      creatorFee: 10000,
      listPrice: 10000,
      brandFeeRate: 0.05,
      payments: [{ id: "p1", kind: "token", amount: 2100, label: "Booking token", at: now, method: "demo" }],
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      createdAt: now,
    });
    return { id, brand, creator };
  }

  test("brand declines a price, creator suggests again, a third is refused, brand can then decline the creator", async () => {
    const { id, brand, creator } = await pendingRequest();
    const offer = (amount: number) => call("POST", `/api/bookings/${id}/offer`, { token: creator.token, body: { amount } });

    const first = await offer(13000);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const declined = await call("POST", `/api/bookings/${id}/offer/decline`, { token: brand.token });
    assert.equal(declined.status, 200, JSON.stringify(declined.body));
    assert.equal(declined.body.booking.status, "pending");

    // The creator can't decline their own price.
    assert.equal((await offer(12500)).status, 200);
    assert.notEqual((await call("POST", `/api/bookings/${id}/offer/decline`, { token: creator.token })).status, 200);
    assert.equal((await call("POST", `/api/bookings/${id}/offer/decline`, { token: brand.token })).status, 200);

    const third = await offer(12000);
    assert.notEqual(third.status, 200);
    assert.match(JSON.stringify(third.body), /2 times/);

    const saved = await dbModels.BookingModel.findOne({ id }).lean<Record<string, any>>();
    assert.equal(saved!.status, "pending");
    assert.deepEqual(saved!.offers.map((o: { status: string }) => o.status), ["declined", "declined"]);
  });
});
