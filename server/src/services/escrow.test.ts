import { describe, expect, it } from "vitest";
import type { Booking } from "../db/types.js";
import * as E from "./escrow.js";
import { cleanDeliverables, defaultTerms, deliverableSummary, priceMultiplier } from "./deliverables.js";

const NOW = Date.parse("2026-12-03T06:30:00Z"); // 12:00 IST
const H = E.HOUR;

function make(over: Partial<Booking> = {}, opts: { offer?: number; together?: number; type?: "instant" | "scheduled" } = {}) {
  const money = E.newBookingMoney({
    listPrice: 10000,
    offerAmount: opts.offer ?? null,
    completedTogether: opts.together ?? 0,
    now: NOW,
    bookingType: opts.type ?? "scheduled",
  });
  return {
    id: "ORB-TEST",
    brandUserId: "b1",
    brandName: "The Loom",
    creatorId: 1,
    creatorName: "Aarohi",
    deliverable: "Instagram Reel",
    date: "2026-12-06",
    time: "11:00",
    location: "Bandra West",
    bookingType: opts.type ?? "scheduled",
    status: "pending",
    createdAt: new Date(NOW).toISOString(),
    ...money,
    ...over,
  } as Booking;
}

const started = (b: Booking): Booking => ({ ...b, status: "in_progress" });
const codesOf = (b: Booking) => b.handshake!.codes;
/** Accepted → the creator types the brand's start code: the shoot is running. */
function startedWithCodes(): Booking {
  const b = E.accept(make(), NOW);
  return E.verifyHandshake(b, "creator", codesOf(b).brand, NOW).booking;
}
/** Shoot done (content due in 24h) and confirmed by the brand: content is next. */
function wrapped(): Booking {
  return E.confirmShoot(E.markShootDone(startedWithCodes(), NOW, NOW + 24 * H), NOW + 2 * 60_000);
}

describe("fees and tokens", () => {
  it("charges a 20% token on the all-in total and holds it in escrow", () => {
    const b = make();
    const m = E.moneyOf(b);
    expect(m.total).toBe(10800); // 10,000 + 8% brand fee
    expect(m.token).toBe(2160);
    expect(m.held).toBe(2160);
    expect(m.balanceDue).toBe(8640);
    expect(m.payout).toBe(8500); // minus 15% commission
  });

  it("drops fees for repeat partners", () => {
    expect(E.feeTier(0)).toMatchObject({ brandFeeRate: 0.08, commissionRate: 0.15 });
    expect(E.feeTier(1)).toMatchObject({ brandFeeRate: 0.05, commissionRate: 0.1 });
    expect(E.feeTier(5)).toMatchObject({ brandFeeRate: 0.03, commissionRate: 0.05 });
  });

  it("platform cut never depends on the balance being paid in-app", () => {
    const m = E.moneyOf(make());
    // what Orbitly keeps (brand fee + commission) is smaller than the token it already holds
    expect(m.brandFee + m.commission).toBeLessThanOrEqual(m.token + m.balance);
    expect(m.token).toBeGreaterThan(m.brandFee);
  });

  it("rejects lowball offers", () => {
    expect(() => make({}, { offer: 4000 })).toThrow(/Minimum offer/);
  });
});

describe("negotiation", () => {
  it("counter then accept trues the token up to 20% of the new total", () => {
    let b = make({}, { offer: 8000 });
    expect(E.moneyOf(b).token).toBe(1728);
    b = E.makeOffer(b, "creator", 9000, "Includes 2 outfits", NOW + 1000);
    expect(() => E.acceptOffer(b, "creator", NOW)).toThrow(/other side/);
    b = E.acceptOffer(b, "brand", NOW + 2000);
    expect(b.status).toBe("accepted");
    expect(b.creatorFee).toBe(9000);
    expect(E.moneyOf(b).held).toBe(E.moneyOf(b).token);
    expect(b.payments!.some((p) => p.kind === "topup")).toBe(true);
  });

  it("creator can't accept while their own counter is open", () => {
    const b = E.makeOffer(make(), "creator", 11000, "", NOW);
    expect(() => E.accept(b, NOW)).toThrow(/counter-offer/);
  });
});

describe("decline, expiry and cancellation refunds", () => {
  it("decline refunds the full token", () => {
    const b = E.decline(make(), NOW);
    expect(b.status).toBe("rejected");
    expect(E.moneyOf(b).held).toBe(0);
    expect(E.moneyOf(b).refunded).toBe(2160);
  });

  it("expires after the response window and refunds", () => {
    const b = make();
    expect(E.expireIfDue(b, NOW + 23 * H)).toBe(b);
    const x = E.expireIfDue(b, NOW + 25 * H);
    expect(x.status).toBe("expired");
    expect(E.moneyOf(x).refunded).toBe(2160);
    const instant = make({}, { type: "instant" });
    expect(E.expireIfDue(instant, NOW + 16 * 60 * 1000).status).toBe("expired");
  });

  it("brand cancelling 24h+ ahead gets everything back", () => {
    const b = E.cancel(E.accept(make(), NOW), "brand", "Plans changed", NOW);
    expect(E.moneyOf(b).refunded).toBe(2160);
    expect(E.moneyOf(b).paidOut).toBe(0);
  });

  it("brand cancelling inside 24h pays the creator half the token", () => {
    const b = E.accept(make({ date: "2026-12-03", time: "20:00" }), NOW);
    const c = E.cancel(b, "brand", "", NOW);
    expect(E.moneyOf(c).paidOut).toBe(1080);
    expect(E.moneyOf(c).refunded).toBe(1080);
    expect(c.cancel?.by).toBe("brand");
  });

  it("creator cancelling always refunds the brand in full", () => {
    const b = E.accept(make({ date: "2026-12-03", time: "20:00" }), NOW);
    expect(E.moneyOf(E.cancel(b, "creator", "", NOW)).refunded).toBe(2160);
  });

  it("can't cancel once the shoot has started", () => {
    expect(() => E.cancel(started(E.accept(make(), NOW)), "brand", "", NOW)).toThrow(/raise an issue/);
  });
});

describe("check-in", () => {
  const spot = { lat: 19.0596, lon: 72.8295 };
  it("passes within 150 m of the pin", () => {
    const b = E.checkIn(E.accept(make({ geo: spot }), NOW), { lat: 19.0604, lon: 72.8295, accuracy: 10 }, NOW);
    expect(b.checkIn?.distanceM).toBeGreaterThan(80);
    expect(b.checkIn?.distanceM).toBeLessThan(100);
  });

  it("rejects a creator 2 km away with the distance", () => {
    const b = E.accept(make({ geo: spot }), NOW);
    try {
      E.checkIn(b, { lat: 19.078, lon: 72.8295, accuracy: 15 }, NOW);
      throw new Error("should have failed");
    } catch (e) {
      expect(e).toBeInstanceOf(E.EscrowError);
      expect((e as E.EscrowError).distanceM).toBeGreaterThan(1900);
      expect((e as Error).message).toMatch(/2\.0 km/);
    }
  });

});

describe("shoot codes", () => {
  const codes = (b: Booking) => b.handshake!.codes;

  it("issues a start code on accept that only the brand sees", () => {
    const b = E.accept(make(), NOW);
    expect(b.handshake?.phase).toBe("start");
    expect(codes(b).brand).toMatch(/^\d{6}$/);
    expect(E.viewHandshake(b.handshake!, "brand").myCode).toBe(codes(b).brand);
    expect(JSON.stringify(E.viewHandshake(b.handshake!, "creator"))).not.toContain(codes(b).brand);
  });

  it("starts the shoot when the creator types the brand's code; the brand never types one", () => {
    let b = E.accept(make(), NOW);
    expect(() => E.verifyHandshake(b, "brand", codes(b).creator, NOW)).toThrow(/Read your code/);
    b = E.verifyHandshake(b, "creator", codes(b).brand, NOW).booking;
    expect(b.status).toBe("in_progress");
    expect(b.startedAt).toBeDefined();
    expect(E.applyTimeRules(b, NOW).handshake?.phase).toBe("start");
  });

  it("Shoot done brings a new end code; typing it confirms the shoot", () => {
    const live = startedWithCodes();
    let b = E.markShootDone(live, NOW, NOW + 24 * H);
    expect(b.handshake?.phase).toBe("end");
    expect(b.shotAt).toBeUndefined();
    expect(codes(b).brand).toMatch(/^\d{6}$/);
    const wrong = E.verifyHandshake(b, "creator", codes(b).brand === "000000" ? "111111" : "000000", NOW);
    expect(wrong.matched).toBe(false);
    b = E.verifyHandshake(wrong.booking, "creator", codes(b).brand, NOW).booking;
    expect(b.shotAt).toBeTruthy();
    expect(E.moneyOf(b).paid).toBe(6480);
  });

  it("there is no end code to enter before Shoot done", () => {
    const live = startedWithCodes();
    expect(() => E.verifyHandshake(live, "creator", codes(live).brand, NOW)).toThrow(/no shoot code/);
  });

  it("rejects the wrong code, counts tries and locks after 5", () => {
    let b = E.accept(make(), NOW);
    for (let i = 0; i < 5; i++) {
      const r = E.verifyHandshake(b, "creator", "000000", NOW);
      expect(r.matched).toBe(false);
      b = r.booking;
    }
    expect(() => E.verifyHandshake(b, "creator", codes(b).brand, NOW)).toThrow(/new code/);
    expect(() => E.refreshHandshakeCode(b, "creator", NOW)).toThrow(/Ask the brand/);
    b = E.refreshHandshakeCode(b, "brand", NOW);
    expect(E.verifyHandshake(b, "creator", codes(b).brand, NOW).matched).toBe(true);
  });

  it("confirming the shoot holds the 40% shoot payment and releases the creator's token share", () => {
    const b = wrapped();
    const m = E.moneyOf(b);
    expect(b.status).toBe("in_progress");
    expect(b.shotAt).toBeTruthy();
    expect(m.paid).toBe(6480); // 20% token + 40% shoot payment of 10,800
    expect(m.paidOut).toBe(1700); // 20% of the 8,500 payout
    expect(m.balanceDue).toBe(4320);
    expect(b.payments!.find((p) => p.kind === "balance")?.label).toMatch(/Shoot payment/);
  });

  it("the shoot can't be closed twice and there are no codes to enter after it", () => {
    const b = wrapped();
    expect(() => E.markShootDone(b, NOW)).toThrow(/already closed/);
    expect(() => E.verifyHandshake(b, "creator", "123456", NOW)).toThrow(/no shoot code/);
  });

  it("Shoot done needs a due date within 7 days and waits for the brand", () => {
    const live = startedWithCodes();
    expect(() => E.markShootDone(live, NOW, NOW + 8 * 24 * H)).toThrow(/7 days/);
    const done = E.markShootDone(live, NOW, NOW + 24 * H);
    expect(done.wrappedAt).toBeTruthy();
    expect(done.contentDueAt).toBe(new Date(NOW + 24 * H).toISOString());
    expect(done.shotAt).toBeUndefined();
    expect(E.moneyOf(done).paid).toBe(2160);
  });

  it("confirms itself 2 hours after Shoot done if the brand doesn't", () => {
    const done = E.markShootDone(startedWithCodes(), NOW, NOW + 24 * H);
    expect(E.applyTimeRules(done, NOW + H).shotAt).toBeUndefined();
    const auto = E.applyTimeRules(done, NOW + 2 * H);
    expect(auto.shotAt).toBeTruthy();
    expect(E.moneyOf(auto).paid).toBe(6480);
  });

  it("raw footage: the brand approves on the spot and everything is paid", () => {
    const done = E.markShootDone(startedWithCodes(), NOW);
    const b = E.finishOnSpot(done, NOW);
    const m = E.moneyOf(b);
    expect(b.status).toBe("completed");
    expect([m.paid, m.paidOut, m.held]).toEqual([10800, 8500, 2300]);
  });

  it("reminds the creator 3h before the due time and the brand can give more time", () => {
    const b = wrapped();
    expect(E.applyTimeRules(b, NOW + 20 * H).dueReminderSentAt).toBeUndefined();
    const reminded = E.applyTimeRules(b, NOW + 22 * H);
    expect(reminded.dueReminderSentAt).toBeTruthy();
    const later = E.extendDue(reminded, NOW + 30 * H);
    expect(later.contentDueAt).toBe(new Date(NOW + 54 * H).toISOString());
    expect(later.dueReminderSentAt).toBeUndefined();
    let x = later;
    x = E.extendDue(E.extendDue(x, NOW), NOW);
    expect(() => E.extendDue(x, NOW)).toThrow(/3 times/);
  });

  it("older accepted bookings get codes when read", () => {
    const legacy = { ...E.accept(make(), NOW), handshake: undefined };
    expect(E.applyTimeRules(legacy, NOW).handshake?.phase).toBe("start");
  });

  it("shows only the area before the creator accepts", () => {
    expect(E.areaOf("Hill Road, Bandra West, Mumbai")).toBe("Mumbai");
    expect(E.areaOf("Remote")).toBe("Remote");
  });
});

describe("three-part payment", () => {
  it("splits the total 20 / 40 / 40", () => {
    const m = E.moneyOf(make());
    expect([m.token, m.shootPayment, m.finalPayment]).toEqual([2160, 4320, 4320]);
    expect(m.token + m.shootPayment + m.finalPayment).toBe(m.total);
  });

  it("content must follow the end code, then approval pays the rest", () => {
    let b = startedWithCodes();
    expect(() => E.deliver(b, { note: "early" }, NOW)).toThrow(/Shoot done/);
    b = wrapped();
    b = E.deliver(b, { link: "https://instagram.com/reel/x" }, NOW + 3 * H);
    expect(b.status).toBe("delivered");
    b = E.approve(b, NOW + 4 * H);
    const m = E.moneyOf(b);
    expect(b.status).toBe("completed");
    expect(m.paid).toBe(10800);
    expect(m.paidOut).toBe(8500);
    expect(m.held).toBe(2300);
  });

  it("a revision goes back to the content stage without new codes", () => {
    let b = E.deliver(wrapped(), { note: "v1" }, NOW);
    b = E.requestRevision(b, "Show the logo", NOW);
    expect(b.status).toBe("in_progress");
    expect(b.shotAt).toBeTruthy();
    expect(E.deliver(b, { note: "v2" }, NOW).status).toBe("delivered");
  });

  it("paying the last part directly settles the rest from escrow", () => {
    const b = E.setBalanceMode(E.deliver(wrapped(), { note: "done" }, NOW), "direct");
    const m = E.moneyOf(E.approve(b, NOW));
    expect(m.direct).toBe(4320);
    expect(m.paidOut).toBe(4180); // 8,500 − 4,320 direct
    expect(m.commissionDue).toBe(0);
    expect(m.held).toBe(2300);
  });

  it("auto-approval after 72h charges the last part", () => {
    const b = E.deliver(wrapped(), { note: "done" }, NOW);
    const done = E.autoApproveIfDue(b, NOW + 73 * H);
    expect(done.status).toBe("completed");
    expect(E.moneyOf(done).paidOut).toBe(8500);
  });
});

describe("delivery, approval and payout", () => {
  it("approve charges the balance and pays the creator minus commission", () => {
    let b = started(E.accept(make(), NOW));
    b = E.deliver(b, { link: "https://instagram.com/reel/x" }, NOW);
    expect(b.status).toBe("delivered");
    b = E.approve(b, NOW + H);
    const m = E.moneyOf(b);
    expect(b.status).toBe("completed");
    expect(m.paid).toBe(10800);
    expect(m.paidOut).toBe(8500);
    expect(m.held).toBe(2300); // brand fee 800 + commission 1,500 = Orbitly revenue
  });

  it("limits revisions to what was included", () => {
    let b = E.deliver(started(E.accept(make(), NOW)), { note: "v1" }, NOW);
    b = E.requestRevision(b, "Brighter edit", NOW);
    expect(b.status).toBe("in_progress");
    b = E.deliver(b, { note: "v2" }, NOW);
    expect(() => E.requestRevision(b, "Again", NOW)).toThrow(/revisions are used/);
  });

  it("auto-approves 72h after delivery", () => {
    const b = E.deliver(started(E.accept(make(), NOW)), { note: "done" }, NOW);
    expect(E.autoApproveIfDue(b, NOW + 71 * H)).toBe(b);
    const done = E.autoApproveIfDue(b, NOW + 73 * H);
    expect(done.status).toBe("completed");
    expect(done.autoApproved).toBe(true);
  });
});

describe("disputes", () => {
  it("freezes auto-approval and support can refund", () => {
    const b = E.deliver(started(E.accept(make(), NOW)), { note: "done" }, NOW);
    const d = E.openDispute(b, "brand", "Wrong product shown", NOW);
    expect(d.autoApproveAt).toBeUndefined();
    expect(E.applyTimeRules(d, NOW + 100 * H).status).toBe("disputed");
    const r = E.resolveDispute(d, "refund", NOW);
    expect(r.status).toBe("refunded");
    expect(E.moneyOf(r).held).toBe(0);
  });

  it("support can release payment to the creator", () => {
    const d = E.openDispute(E.deliver(started(E.accept(make(), NOW)), { note: "x" }, NOW), "creator", "Brand silent", NOW);
    expect(E.resolveDispute(d, "release", NOW).status).toBe("completed");
  });
});

describe("chat safety", () => {
  it.each([
    ["call me on 98765 43210", "[number hidden]"],
    ["+91-9876543210", "[number hidden]"],
    ["mail aarohi@gmail.com", "[email hidden]"],
    ["pay aarohi@okaxis", "[UPI hidden]"],
    ["ping me on WhatsApp", "[off-app contact hidden]"],
  ])("masks %s", (input, label) => {
    const r = E.maskContactInfo(input);
    expect(r.masked).toBe(true);
    expect(r.text).toContain(label);
  });

  it("leaves normal messages alone", () => {
    expect(E.maskContactInfo("Shoot at 11, bring 3 outfits. Budget ₹25,000").masked).toBe(false);
  });
});

describe("price changes after the deal", () => {
  it("lets either side change the price before the shoot and trues up the token", () => {
    const accepted = E.accept(make(), NOW);
    const offered = E.makeOffer(accepted, "creator", 12000, "extra reel", NOW);
    expect(offered.status).toBe("accepted");
    const agreed = E.acceptOffer(offered, "brand", NOW);
    expect(agreed.creatorFee).toBe(12000);
    expect(E.moneyOf(agreed).held).toBe(E.moneyOf(agreed).token);
    expect(agreed.acceptedAt).toBe(accepted.acceptedAt);
    expect(agreed.handshake).toEqual(accepted.handshake);
  });

  it("locks the price once the shoot has started", () => {
    const running = started(E.accept(make(), NOW));
    expect(() => E.makeOffer(running, "brand", 9000, "", NOW)).toThrow(/can't change/);
  });

  it("only the sender can withdraw an offer", () => {
    const offered = E.makeOffer(make(), "brand", 9000, "", NOW);
    expect(() => E.withdrawOffer(offered, "creator")).toThrow();
    expect(E.withdrawOffer(offered, "brand").offers!.some((o) => o.status === "open")).toBe(false);
  });
});

describe("group requests", () => {
  it("moves the single token to the creator who accepts and fills the rest", () => {
    const lead = make({ id: "A", groupId: "G" });
    const other = { ...make({ id: "B", groupId: "G" }), payments: [] };
    const [from, to] = E.moveToken(lead, other, NOW);
    expect(E.heldInEscrow(from)).toBe(0);
    expect(E.heldInEscrow(to)).toBe(E.moneyOf(to).token);
    const filled = E.fill(from, "B");
    expect(filled.status).toBe("filled");
    expect(filled.filledBy).toBe("B");
  });
});

describe("trip to the shoot spot", () => {
  const spot = { lat: 19.0596, lon: 72.8295 };
  it("tracks distance and ETA and marks arrival near the pin", () => {
    const b = E.startJourney(E.accept(make({ geo: spot }), NOW), NOW);
    const far = E.pingJourney(b, { lat: 19.1, lon: 72.85, accuracy: 20 }, NOW + 60_000);
    expect(far.journey!.distanceM).toBeGreaterThan(4000);
    expect(far.journey!.etaMin).toBeGreaterThan(5);
    expect(far.journey!.arrivedAt).toBeUndefined();
    const near = E.pingJourney(far, { lat: 19.0597, lon: 72.8296, accuracy: 10 }, NOW + 20 * 60_000);
    expect(near.journey!.arrivedAt).toBeTruthy();
    expect(near.journey!.etaMin).toBe(0);
  });

  it("needs a confirmed booking", () => {
    expect(() => E.startJourney(make(), NOW)).toThrow();
  });
});

describe("paying the balance directly", () => {
  it("records the direct payment and turns the shortfall into commission due", () => {
    const b = E.setBalanceMode(started(E.accept(make(), NOW)), "direct");
    const done = E.approve(b, NOW, false);
    const m = E.moneyOf(done);
    expect(m.direct).toBe(8640);
    expect(m.balanceDue).toBe(0);
    // Creator got 8,640 directly but earns 8,500 → owes 140; Orbitly keeps the 2,160 token.
    expect(m.commissionDue).toBe(140);
    expect(m.paidOut).toBe(0);
  });

  it("auto-approval always charges through the app", () => {
    const b = { ...E.setBalanceMode(started(E.accept(make(), NOW)), "direct"), status: "delivered" as const };
    const done = E.approve(b, NOW, true);
    expect(E.moneyOf(done).direct).toBe(0);
  });
});

describe("closing a started shoot by agreement", () => {
  const live = () => started(E.accept(make(), NOW));

  it("needs the other side to agree, then refunds the held payment", () => {
    const asked = E.requestClose(live(), "brand", "Location fell through", NOW);
    expect(asked.status).toBe("in_progress");
    expect(() => E.respondClose(asked, "brand", true, NOW)).toThrow(/other side/);
    const closed = E.respondClose(asked, "creator", true, NOW);
    expect(closed.status).toBe("cancelled");
    expect(closed.closeRequest).toBeUndefined();
    expect(E.moneyOf(closed).refunded).toBe(2160);
    expect(E.moneyOf(closed).held).toBe(0);
  });

  it("declining or withdrawing keeps the shoot going", () => {
    const asked = E.requestClose(live(), "creator", "", NOW);
    expect(E.respondClose(asked, "brand", false, NOW)).toMatchObject({ status: "in_progress", closeRequest: undefined });
    expect(E.respondClose(asked, "creator", false, NOW).closeRequest).toBeUndefined();
  });

  it("points bookings that haven't started to cancel", () => {
    expect(() => E.requestClose(E.accept(make(), NOW), "brand", "", NOW)).toThrow(/cancel it instead/);
  });
});

describe("counter-offer before accepting", () => {
  it("an instant request stays instant: the brand gets minutes, not a day, to answer a new price", () => {
    const countered = E.makeOffer(make({}, { type: "instant" }), "creator", 12000, "", NOW);
    expect(Date.parse(countered.expiresAt!) - NOW).toBe(E.RESPONSE_WINDOW_MS.instant);
    expect(E.makeOffer(make(), "creator", 12000, "", NOW).expiresAt).toBe(new Date(NOW + E.RESPONSE_WINDOW_MS.scheduled).toISOString());
  });

  it("nothing is charged for a counter the brand hasn't accepted, and declining refunds everything", () => {
    const request = make({}, { type: "instant" });
    const countered = E.makeOffer(request, "creator", 13000, "", NOW);
    expect(countered.creatorFee).toBe(request.creatorFee);
    expect(E.moneyOf(countered).held).toBe(E.moneyOf(request).held);
    expect(() => E.accept(countered, NOW)).toThrow(/counter-offer/);
    const declined = E.cancel(countered, "brand", "Brand declined the creator's price", NOW);
    expect(E.moneyOf(declined).refunded).toBe(E.moneyOf(request).held);
    expect(E.moneyOf(declined).paidOut).toBe(0);
  });

  it("accepting the counter books the creator at the new price and tops up the token", () => {
    const countered = E.makeOffer(make({}, { type: "instant" }), "creator", 13000, "", NOW);
    const booked = E.acceptOffer(countered, "brand", NOW);
    expect(booked.status).toBe("accepted");
    expect(booked.creatorFee).toBe(13000);
    expect(E.moneyOf(booked).held).toBe(E.moneyOf(booked).token);
  });
});

describe("two rounds of price suggestions", () => {
  it("declining a price keeps the request open at the brand's price, and the creator can still accept it", () => {
    const request = make({}, { type: "instant" });
    const declined = E.declineOffer(E.makeOffer(request, "creator", 13000, "", NOW), "brand", NOW);
    expect(declined.status).toBe("pending");
    expect(declined.offers!.at(-1)!.status).toBe("declined");
    expect(E.moneyOf(declined).held).toBe(E.moneyOf(request).held);
    const booked = E.accept(declined, NOW);
    expect(booked.status).toBe("accepted");
    expect(booked.creatorFee).toBe(request.creatorFee);
  });

  it("the creator gets two suggestions; a third is refused", () => {
    const one = E.declineOffer(E.makeOffer(make(), "creator", 13000, "", NOW), "brand", NOW);
    const two = E.makeOffer(one, "creator", 12500, "", NOW);
    expect(E.creatorCounters(two)).toBe(2);
    expect(() => E.makeOffer(E.declineOffer(two, "brand", NOW), "creator", 12000, "", NOW)).toThrow(/2 times/);
  });

  it("only the other side can decline, and only while the request is open", () => {
    const countered = E.makeOffer(make(), "creator", 13000, "", NOW);
    expect(() => E.declineOffer(countered, "creator", NOW)).toThrow(/no price/);
    expect(() => E.declineOffer(make(), "brand", NOW)).toThrow(/no price/);
  });
});

describe("creator's minimum price", () => {
  it("brands can offer down to the creator's own minimum, not below", () => {
    expect(E.minOfferFor(18000)).toBe(9000);
    expect(E.minOfferFor(18000, 2000)).toBe(2000);
    expect(E.minOfferFor(18000, 25000)).toBe(18000);
    const base = { listPrice: 18000, completedTogether: 0, now: NOW, bookingType: "instant" as const };
    expect(E.newBookingMoney({ ...base, offerAmount: 2500, minPrice: 2000 }).creatorFee).toBe(2500);
    expect(() => E.newBookingMoney({ ...base, offerAmount: 1500, minPrice: 2000 })).toThrow(/₹2,000/);
    expect(() => E.newBookingMoney({ ...base, offerAmount: 2500 })).toThrow(/₹9,000/);
  });

  it("price suggestions on a request respect the minimum stored on it", () => {
    const b = { ...make(), minPrice: 3000 };
    expect(E.makeOffer(b, "brand", 3500, "", NOW).offers!.at(-1)!.amount).toBe(3500);
    expect(() => E.makeOffer(b, "brand", 2500, "", NOW)).toThrow(/₹3,000/);
  });
});

describe("confirm the details, then pay (payAfterConfirm)", () => {
  const later = (over: Partial<Booking> = {}, type: "instant" | "scheduled" = "scheduled") => {
    const money = E.newBookingMoney({ listPrice: 10000, offerAmount: null, completedTogether: 0, now: NOW, bookingType: type, payLater: true });
    return make({ ...money, ...over }, { type });
  };
  const terms = defaultTerms({ deliverable: "Collab Reel", date: "2026-12-06", location: "Bandra West", deliverables: [{ type: "collab_reel", qty: 2 }] });

  it("charges nothing with the request", () => {
    const b = later();
    expect(b.payments).toEqual([]);
    expect(E.moneyOf(b).held).toBe(0);
    expect(E.awaitingConfirm(b)).toBe(true);
  });

  it("accepting gives no start code and a confirm deadline", () => {
    const b = E.accept(later(), NOW);
    expect(b.status).toBe("accepted");
    expect(b.handshake).toBeUndefined();
    expect(Date.parse(b.confirm!.deadlineAt!) - NOW).toBe(E.CONFIRM_DEADLINE_MS.scheduled);
    expect(E.applyTimeRules(b, NOW + 60_000).handshake).toBeUndefined();
    expect(() => E.startJourney(b, NOW)).toThrow(/confirmed/);
    expect(() => E.checkIn(b, { lat: 0, lon: 0, accuracy: 5 }, NOW)).toThrow(/pay the token/);
    expect(() => E.verifyHandshake(b, "creator", "123456", NOW)).toThrow();
  });

  it("brand sends → creator agrees → brand pays → start code", () => {
    let b = E.accept(later(), NOW);
    expect(() => E.payToken(b, NOW)).toThrow(/agree/);
    expect(() => E.agreeTerms(b, 1, NOW)).toThrow(/hasn't sent/);
    b = E.sendTerms(b, { ...terms, revisions: 2 }, NOW);
    expect(b.confirm!.version).toBe(1);
    expect(b.revisionsIncluded).toBe(2);
    b = E.agreeTerms(b, 1, NOW);
    b = E.payToken(b, NOW);
    expect(E.awaitingConfirm(b)).toBe(false);
    expect(E.moneyOf(b).held).toBe(2160);
    expect(b.handshake?.phase).toBe("start");
    const started = E.verifyHandshake(b, "creator", b.handshake!.codes.brand, NOW).booking;
    expect(started.status).toBe("in_progress");
  });

  it("changing the details clears the creator's agreement", () => {
    let b = E.agreeTerms(E.sendTerms(E.accept(later(), NOW), terms, NOW), 1, NOW);
    b = E.sendTerms(b, { ...terms, usageMonths: 12 }, NOW);
    expect(b.confirm!.creatorAgreedAt).toBeUndefined();
    expect(() => E.agreeTerms(b, 1, NOW)).toThrow(/changed/);
    b = E.askTermChanges(b, "Make it one reel", NOW);
    expect(b.confirm!.changesNote).toBe("Make it one reel");
  });

  it("a price change before payment moves nothing", () => {
    let b = E.accept(later(), NOW);
    b = E.makeOffer(b, "brand", 8000, "", NOW);
    b = E.acceptOffer(b, "creator", NOW);
    expect(b.payments).toEqual([]);
    expect(b.price).toBe(8640);
    expect(b.handshake).toBeUndefined();
  });

  it("lapses if not confirmed and paid in time; nothing to refund", () => {
    const b = E.accept(later({}, "instant"), NOW);
    expect(E.applyTimeRules(b, NOW + 29 * 60_000).status).toBe("accepted");
    const lapsed = E.applyTimeRules(b, NOW + 31 * 60_000);
    expect(lapsed.status).toBe("expired");
    expect(E.moneyOf(lapsed).refunded).toBe(0);
  });

  it("barter-only bookings carry no money", () => {
    const money = E.newBookingMoney({ listPrice: 0, offerAmount: null, completedTogether: 0, now: NOW, bookingType: "scheduled", payLater: true });
    let b = E.accept(make(money), NOW);
    b = E.payToken(E.agreeTerms(E.sendTerms(b, terms, NOW), 1, NOW), NOW);
    expect(E.moneyOf(b).total).toBe(0);
    expect(b.payments).toEqual([]);
    expect(b.handshake?.phase).toBe("start");
  });

  it("shows the GST inside the platform fee", () => {
    const q = E.quote(10000, { brandFeeRate: 0.08, commissionRate: 0.15 });
    expect(q.brandFee).toBe(800);
    expect(q.gst).toBe(122);
    expect(q.total).toBe(10800);
  });
});

describe("deliverables", () => {
  it("prices several deliverables as reels' worth of work", () => {
    expect(priceMultiplier([{ type: "collab_reel", qty: 2 }, { type: "story", qty: 3 }])).toBe(2.75);
    expect(priceMultiplier([{ type: "story", qty: 1 }], { priceValue: 10000, storyPrice: 4000 })).toBe(0.4);
    expect(deliverableSummary([{ type: "collab_reel", qty: 2 }, { type: "story", qty: 1 }])).toBe("2× Collab Reel + Story");
    expect(cleanDeliverables([{ type: "story", qty: 1 }, { type: "story", qty: 2 }, { type: "other", qty: 0 }])).toEqual([{ type: "story", qty: 3 }]);
  });

  it("starts the terms from the request", () => {
    const t = defaultTerms({ deliverable: "x", date: "2026-12-06", location: "Remote", contentPlan: "raw", deliverables: [{ type: "brand_video", qty: 1 }] });
    expect(t.publishOn).toBe("none");
    expect(t.rawFootage).toBe(true);
    expect(t.editing).toBe("brand");
    expect(t.travel).toBe("none");
    expect(t.deliveryDate).toBe("2026-12-09");
  });
});
