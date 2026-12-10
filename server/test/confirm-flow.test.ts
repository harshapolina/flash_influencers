import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { PNG_1x1, call, dbModels, registerUser, startApp, stopApp } from "./helpers.js";

/** Approved brand + creator with a 10,000 reel price, ready to book. */
async function pair() {
  const brand = await registerUser("brand");
  const creator = await registerUser("creator");
  await dbModels.UserModel.updateMany(
    { id: { $in: [brand.userId, creator.userId] } },
    { $set: { applicationStatus: "approved", accountStatus: "active", emailVerified: true, requirementsMet: true } },
  );
  const profile = await dbModels.CreatorModel.findOneAndUpdate(
    { userId: creator.userId },
    {
      $set: {
        priceValue: 10000,
        price: "₹10K",
        available: true,
        availability: { workingDays: [1, 2, 3, 4, 5, 6, 7] /* Monday = 1 … Sunday = 7 */, startTime: "09:00", endTime: "20:00", leadTime: "1 day", sameDay: true, dayOverrides: {}, personalBlocks: [] },
      },
    },
    { new: true },
  ).lean<{ id: number }>();
  return { brand, creator, creatorId: profile!.id };
}

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

describe("booking form → request → accept → confirm details → pay", () => {
  before(startApp);
  after(stopApp);

  test("several deliverables are priced together, nothing is charged until the details are agreed and paid", async () => {
    const { brand, creator, creatorId } = await pair();
    const upload = await call("POST", "/api/references", { token: brand.token, raw: PNG_1x1, contentType: "application/octet-stream" });
    assert.equal(upload.status, 201, JSON.stringify(upload.body));
    const fileId = upload.body.file.id as string;
    assert.equal(upload.body.file.kind, "image");
    // Text is not an image or video.
    assert.equal((await call("POST", "/api/references", { token: brand.token, raw: Buffer.from("hello world, not a file"), contentType: "application/octet-stream" })).status, 415);

    const made = await call("POST", "/api/bookings", {
      token: brand.token,
      body: {
        creatorId,
        deliverable: "ignored — the server names it",
        date: inDays(3),
        time: "12:00",
        location: "Banjara Hills, Hyderabad",
        bookingType: "scheduled",
        deliverables: [{ type: "collab_reel", qty: 2 }, { type: "story", qty: 3 }],
        paymentType: "paid_barter",
        barterDetails: "Dinner for two",
        references: [{ kind: "link", url: "https://www.instagram.com/reel/abc123/" }, { kind: "image", fileId, name: "moodboard.png" }],
        durationMins: 480,
        payAfterConfirm: true,
      },
    });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const booking = made.body.booking;
    assert.equal(booking.deliverable, "2× Collab Reel + 3× Story");
    assert.equal(booking.creatorFee, 27500); // 10,000 × (2 + 0.75)
    assert.equal(booking.money.paid, 0);
    assert.equal(booking.money.held, 0);
    assert.equal(booking.paymentType, "paid_barter");
    assert.equal(booking.references.length, 2);
    assert.equal(booking.durationMins, 480);
    assert.ok(booking.money.gst > 0);
    const id = booking.id as string;
    const b = (path: string, body?: unknown) => call("POST", `/api/bookings/${id}${path}`, { token: brand.token, body });
    const c = (path: string, body?: unknown) => call("POST", `/api/bookings/${id}${path}`, { token: creator.token, body });

    // The creator who got the request can open the reference; another creator can't.
    assert.equal((await call("GET", `/api/references/${fileId}`, { token: creator.token })).status, 200);
    const stranger = await registerUser("creator");
    assert.equal((await call("GET", `/api/references/${fileId}`, { token: stranger.token })).status, 404);

    const accepted = await call("PATCH", `/api/bookings/${id}`, { token: creator.token, body: { status: "accepted" } });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    assert.equal(accepted.body.booking.status, "accepted");
    assert.equal(accepted.body.booking.handshake, undefined);
    assert.ok(accepted.body.booking.confirm.deadlineAt);
    // No trip or code before the details are confirmed and paid.
    assert.equal((await c("/journey/start")).status, 400);
    assert.equal((await b("/pay")).status, 400);

    const draft = await call("GET", `/api/bookings/${id}/terms/draft`, { token: brand.token });
    assert.equal(draft.status, 200);
    assert.equal(draft.body.terms.publishOn, "both");
    assert.equal(draft.body.terms.barterDetails, "Dinner for two");
    assert.equal((await c("/terms", draft.body.terms)).status, 403);
    const sent = await b("/terms", { ...draft.body.terms, revisions: 2, usageRights: "ads", usageMonths: 6, travel: "brand", travelAmount: 500 });
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    assert.equal(sent.body.booking.confirm.version, 1);
    assert.equal(sent.body.booking.revisionsIncluded, 2);

    assert.equal((await c("/terms/changes", { note: "Can we do 1 story instead?" })).status, 200);
    const resent = await b("/terms", { ...sent.body.booking.confirm.terms, deliverables: [{ type: "collab_reel", qty: 2 }, { type: "story", qty: 1 }] });
    assert.equal(resent.body.booking.confirm.version, 2);
    assert.ok(!resent.body.booking.confirm.changesNote);
    assert.equal((await c("/terms/agree", { version: 1 })).status, 400);
    assert.equal((await c("/terms/agree", { version: 2 })).status, 200);

    const paid = await b("/pay", { paymentMethod: "upi" });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.ok(paid.body.booking.confirm.paidAt);
    assert.equal(paid.body.booking.money.held, paid.body.booking.money.token);
    assert.match(paid.body.booking.handshake.myCode, /^\d{6}$/);
    assert.equal((await c("/journey/start")).status, 200);
  });

  test("barter-only requests carry no money and still confirm", async () => {
    const { brand, creator, creatorId } = await pair();
    const made = await call("POST", "/api/bookings", {
      token: brand.token,
      body: {
        creatorId,
        deliverable: "x",
        date: inDays(4),
        location: "Remote",
        deliverables: [{ type: "product_review", qty: 1 }],
        paymentType: "barter",
        barterDetails: "Skincare kit",
        payAfterConfirm: true,
      },
    });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.booking.money.total, 0);
    const id = made.body.booking.id;
    await call("PATCH", `/api/bookings/${id}`, { token: creator.token, body: { status: "accepted" } });
    const draft = (await call("GET", `/api/bookings/${id}/terms/draft`, { token: brand.token })).body.terms;
    assert.equal(draft.travel, "none");
    await call("POST", `/api/bookings/${id}/terms`, { token: brand.token, body: draft });
    await call("POST", `/api/bookings/${id}/terms/agree`, { token: creator.token, body: { version: 1 } });
    const paid = await call("POST", `/api/bookings/${id}/pay`, { token: brand.token, body: {} });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.equal(paid.body.booking.money.paid, 0);
  });

  test("barter needs details", async () => {
    const { brand, creatorId } = await pair();
    const r = await call("POST", "/api/bookings", {
      token: brand.token,
      body: { creatorId, deliverable: "x", date: inDays(4), location: "Remote", deliverables: [{ type: "story", qty: 1 }], paymentType: "barter", payAfterConfirm: true },
    });
    assert.equal(r.status, 400);
  });

  test("old-style requests still pay the token up front", async () => {
    const { brand, creatorId } = await pair();
    const r = await call("POST", "/api/bookings", {
      token: brand.token,
      body: { creatorId, deliverable: "Instagram Reel", date: inDays(5), location: "Remote" },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.booking.money.held, 2160);
    assert.equal(r.body.booking.confirm, undefined);
  });

  test("the app's request: form details, token paid up front, accept goes straight to the start code", async () => {
    const { brand, creator, creatorId } = await pair();
    const made = await call("POST", "/api/bookings", {
      token: brand.token,
      body: {
        creatorId,
        date: inDays(3),
        time: "12:00",
        location: "Banjara Hills, Hyderabad",
        deliverables: [{ type: "collab_reel", qty: 2 }, { type: "story", qty: 1 }],
        paymentType: "paid_barter",
        barterDetails: "Dinner for two",
        references: [{ kind: "link", url: "https://www.instagram.com/reel/abc123/" }],
        durationMins: 120,
        paymentMethod: "upi",
      },
    });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.booking.confirm, undefined);
    assert.ok(made.body.booking.money.held > 0);
    const accepted = await call("PATCH", `/api/bookings/${made.body.booking.id}`, { token: creator.token, body: { status: "accepted" } });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    assert.ok(accepted.body.booking.handshake);
    const seen = await call("GET", `/api/bookings/${made.body.booking.id}`, { token: brand.token });
    assert.match(seen.body.booking.handshake.myCode, /^\d{6}$/);

    const barter = await call("POST", "/api/bookings", {
      token: brand.token,
      body: { creatorId, date: inDays(4), location: "Remote", deliverables: [{ type: "product_review", qty: 1 }], paymentType: "barter", barterDetails: "Skincare kit" },
    });
    assert.equal(barter.status, 201, JSON.stringify(barter.body));
    assert.equal(barter.body.booking.money.total, 0);
    const ok = await call("PATCH", `/api/bookings/${barter.body.booking.id}`, { token: creator.token, body: { status: "accepted" } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.ok(ok.body.booking.handshake);
  });

  test("creators set the details brands filter by", async () => {
    const { creator } = await pair();
    const r = await call("PATCH", "/api/creators/me/details", {
      token: creator.token,
      body: { gender: "female", languages: ["Telugu", "English"], audienceCities: ["Hyderabad"] },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.creator.gender, "female");
    assert.deepEqual(r.body.creator.languages, ["Telugu", "English"]);
  });
});
