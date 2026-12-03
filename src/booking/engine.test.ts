import { describe, expect, it } from "vitest";
import * as E from "./engine";
import type { Booking, NewBookingInput } from "./engine";

const H = 3600_000;
const T0 = new Date("2026-12-03T09:00:00").getTime();

const input = (over: Partial<NewBookingInput> = {}): NewBookingInput => ({
  creatorId: 1,
  brandName: "The Loom",
  packageName: "Instagram Reel",
  packageDetail: "Up to 60 sec · 1 revision",
  revisionsIncluded: 1,
  listPrice: 28000,
  offerAmount: null,
  mode: "onsite",
  shootDate: "2026-12-05",
  shootTime: "11:00",
  area: "Mumbai",
  address: "14 Hill Road, Bandra West",
  brief: "Summer try-on",
  completedTogether: 0,
  welcomeOffer: false,
  credit: 0,
  ...over,
});

const fresh = (over: Partial<NewBookingInput> = {}) => E.createBooking(input(over), T0);
const shootDay = new Date("2026-12-05T11:30:00").getTime();
const fixed = () => 0.5; // deterministic OTP → 5500

/** Walks a booking all the way to "delivered". */
function toDelivered(b: Booking) {
  let x = E.acceptRequest(b, T0 + H);
  x = E.checkIn(x, shootDay, fixed);
  x = E.verifyOtp(x, x.otp!, shootDay + 60_000).booking;
  return E.deliver(x, { images: ["a.jpg"], link: "", note: "final cut" }, shootDay + 3 * H);
}

describe("pricing & fees", () => {
  it("charges a 20% token on creator fee + 8% platform fee for a first booking", () => {
    const b = fresh();
    expect(E.brandFee(b)).toBe(2240);
    expect(E.brandTotal(b)).toBe(30240);
    expect(b.tokenPaid).toBe(6048);
    expect(E.balanceDue(b)).toBe(30240 - 6048);
    expect(E.heldInEscrow(b)).toBe(6048);
  });

  it("waives the platform fee with the welcome offer and applies credit", () => {
    const q = E.quote({ listPrice: 28000, offerAmount: null, completedTogether: 0, welcomeOffer: true, credit: 500 });
    expect(q.fee).toBe(0);
    expect(q.total).toBe(27500);
    expect(q.token).toBe(5500);
  });

  it("lowers fees for repeat pairs (15% → 10% → 5% commission)", () => {
    expect(E.feeTier(0).commissionRate).toBe(0.15);
    expect(E.feeTier(1).commissionRate).toBe(0.1);
    expect(E.feeTier(5).commissionRate).toBe(0.05);
    expect(E.feeTier(2).brandFeeRate).toBe(0.03);
  });

  it("subscription plans cap the platform fee", () => {
    const base = { listPrice: 28000, offerAmount: null, completedTogether: 0, welcomeOffer: false, credit: 0 };
    expect(E.quote({ ...base, planFeeCap: E.PLAN_FEE_CAP.Starter }).fee).toBe(2240);
    expect(E.quote({ ...base, planFeeCap: E.PLAN_FEE_CAP.Growth }).fee).toBe(1400);
    expect(E.quote({ ...base, planFeeCap: E.PLAN_FEE_CAP.Scale }).fee).toBe(0);
    // loyal-pair rate (3%) still wins when it's lower than the plan cap
    expect(E.quote({ ...base, completedTogether: 3, planFeeCap: E.PLAN_FEE_CAP.Growth }).brandFeeRate).toBe(0.03);
  });

  it("rejects lowball offers below 50% of list price", () => {
    expect(() => fresh({ offerAmount: 9000 })).toThrow(E.BookingError);
  });

  it("requires an address for on-site shoots", () => {
    expect(() => fresh({ address: "  " })).toThrow(/address/);
  });

  it("parses price labels", () => {
    expect(E.parsePrice("₹28K")).toBe(28000);
    expect(E.parsePrice("₹4.2L")).toBe(420000);
    expect(E.parsePrice("₹1,500")).toBe(1500);
  });
});

describe("accept / negotiate", () => {
  it("creator accepts at list price → confirmed", () => {
    const b = E.acceptRequest(fresh(), T0 + H);
    expect(b.status).toBe("confirmed");
    expect(b.creatorFee).toBe(28000);
  });

  it("counter-offer flow: creator counters, brand accepts the new price", () => {
    let b = E.makeOffer(fresh(), "creator", 32000, "Includes travel", T0 + H);
    expect(b.status).toBe("negotiating");
    expect(() => E.acceptOffer(b, "creator", T0 + 2 * H)).toThrow(/own offer/);
    expect(() => E.acceptRequest(b, T0 + 2 * H)).toThrow(/Waiting for the brand/);
    b = E.acceptOffer(b, "brand", T0 + 2 * H);
    expect(b.status).toBe("confirmed");
    expect(b.creatorFee).toBe(32000);
    // token stays as paid; the higher price only increases the balance
    expect(b.tokenPaid).toBe(6048);
    expect(E.balanceDue(b)).toBe(32000 + 2560 - 6048);
  });

  it("refunds the token difference if the agreed price drops below it", () => {
    let b = fresh({ listPrice: 10000 });
    b = { ...b, tokenPaid: 20000, payments: [{ ...b.payments[0], amount: 20000 }] };
    b = E.makeOffer(b, "brand", 8000, "", T0 + H);
    b = E.acceptOffer(b, "creator", T0 + 2 * H);
    expect(E.sum(b, "refund")).toBe(20000 - E.brandTotal(b));
  });

  it("supersedes older offers when a new one is sent", () => {
    let b = E.makeOffer(fresh(), "creator", 32000, "", T0 + H);
    b = E.makeOffer(b, "brand", 30000, "", T0 + 2 * H);
    expect(b.offers.filter((o) => o.status === "open")).toHaveLength(1);
    expect(E.openOffer(b)?.amount).toBe(30000);
  });
});

describe("decline, expiry & replacement", () => {
  it("decline keeps the token for a one-tap replacement, then refunds on request", () => {
    let b = E.declineRequest(fresh(), "Not available", T0 + H);
    expect(b.status).toBe("declined");
    expect(E.awaitingReplacement(b)).toBe(true);
    b = E.refundHeldToken(b, T0 + 2 * H);
    expect(E.heldInEscrow(b)).toBe(0);
    expect(E.sum(b, "refund")).toBe(6048);
  });

  it("expires after 24h with no response and auto-refunds 24h later", () => {
    let b = fresh();
    expect(E.expireIfDue(b, T0 + 23 * H)).toBe(b);
    b = E.expireIfDue(b, T0 + 25 * H);
    expect(b.status).toBe("expired");
    expect(E.autoRefundIfDue(b, T0 + 30 * H)).toBe(b);
    b = E.autoRefundIfDue(b, T0 + 50 * H);
    expect(E.heldInEscrow(b)).toBe(0);
  });

  it("moves the held token to a replacement creator and asks only for the top-up", () => {
    const declined = E.declineRequest(fresh(), "", T0 + H);
    const r = E.transferToReplacement(declined, input({ creatorId: 4, listPrice: 34000 }), T0 + 2 * H);
    expect(r.replacement.status).toBe("requested");
    expect(r.replacement.replacementOf).toBe(declined.id);
    expect(E.heldInEscrow(r.original)).toBe(0);
    expect(r.topUp).toBe(r.replacement.tokenPaid - 6048);
    expect(E.heldInEscrow(r.replacement)).toBe(r.replacement.tokenPaid);
  });

  it("refunds leftover when the replacement is cheaper", () => {
    const declined = E.declineRequest(fresh(), "", T0 + H);
    const r = E.transferToReplacement(declined, input({ creatorId: 3, listPrice: 16000 }), T0 + 2 * H);
    expect(r.topUp).toBe(0);
    expect(r.leftover).toBe(6048 - r.replacement.tokenPaid);
    expect(E.sum(r.original, "refund")).toBe(r.leftover);
  });
});

describe("shoot day: check-in & OTP", () => {
  it("check-in only opens on the shoot day", () => {
    const b = E.acceptRequest(fresh(), T0 + H);
    expect(() => E.checkIn(b, T0 + 2 * H)).toThrow(/shoot day/);
    expect(E.checkIn(b, shootDay, fixed).otp).toBe("5500");
  });

  it("starts the shoot only with the right code and limits attempts", () => {
    let b = E.checkIn(E.acceptRequest(fresh(), T0 + H), shootDay, fixed);
    for (let i = 0; i < E.MAX_OTP_ATTEMPTS; i++) {
      const r = E.verifyOtp(b, "0000", shootDay);
      expect(r.ok).toBe(false);
      b = r.booking;
    }
    expect(() => E.verifyOtp(b, "5500", shootDay)).toThrow(/Too many attempts/);
    b = E.regenerateOtp(b, shootDay, () => 0.1);
    const ok = E.verifyOtp(b, b.otp!, shootDay);
    expect(ok.ok).toBe(true);
    expect(ok.booking.status).toBe("in_progress");
    expect(ok.booking.otp).toBeNull();
  });

  it("remote bookings skip OTP: ship → start", () => {
    let b = E.acceptRequest(fresh({ mode: "remote", address: "" }), T0 + H);
    expect(() => E.checkIn(b, shootDay)).toThrow();
    expect(() => E.startRemote(b, T0 + 2 * H)).toThrow(/ships/);
    b = E.markShipped(b, T0 + 2 * H);
    b = E.startRemote(b, T0 + 3 * H);
    expect(b.status).toBe("in_progress");
  });
});

describe("delivery, approval & payout", () => {
  it("brand approves → pays balance, creator gets fee minus commission, escrow empties", () => {
    const d = toDelivered(fresh());
    expect(d.status).toBe("delivered");
    const done = E.approve(d, shootDay + 5 * H);
    expect(done.status).toBe("completed");
    expect(done.balancePaid).toBe(30240 - 6048);
    expect(E.creatorPayout(done)).toBe(23800);
    expect(E.sum(done, "payout")).toBe(23800);
    expect(E.heldInEscrow(done)).toBe(0);
    expect(E.platformRevenue(done)).toBe(2240 + 4200);
  });

  it("revisions are limited to what the package includes", () => {
    let d = toDelivered(fresh());
    d = E.requestRevision(d, "Brighter grade", shootDay + 4 * H);
    expect(d.status).toBe("revision_requested");
    d = E.deliver(d, { images: ["b.jpg"], link: "", note: "" }, shootDay + 6 * H);
    expect(() => E.requestRevision(d, "Again", shootDay + 7 * H)).toThrow(/revisions/);
  });

  it("auto-approves 72h after delivery", () => {
    const d = toDelivered(fresh());
    expect(E.autoApproveIfDue(d, d.deliveredAt! + 71 * H).status).toBe("delivered");
    expect(E.autoApproveIfDue(d, d.deliveredAt! + 73 * H).status).toBe("completed");
  });

  it("delivery needs a file or a link", () => {
    let b = E.acceptRequest(fresh(), T0 + H);
    b = E.checkIn(b, shootDay, fixed);
    b = E.verifyOtp(b, "5500", shootDay).booking;
    expect(() => E.deliver(b, { images: [], link: " ", note: "" }, shootDay)).toThrow();
  });
});

describe("cancellations, no-shows & disputes", () => {
  it("brand cancels early → full refund", () => {
    const b = E.cancelBooking(E.acceptRequest(fresh(), T0 + H), "brand", "", T0 + 2 * H);
    expect(E.sum(b, "refund")).toBe(6048);
  });

  it("brand cancels within 24h of the shoot → creator keeps 50% of token", () => {
    const b = E.cancelBooking(E.acceptRequest(fresh(), T0 + H), "brand", "", shootDay - 2 * H);
    expect(E.sum(b, "cancellation_fee")).toBe(3024);
    expect(E.sum(b, "refund")).toBe(3024);
  });

  it("creator cancels a confirmed booking → brand refund + ₹500 credit", () => {
    const b = E.cancelBooking(E.acceptRequest(fresh(), T0 + H), "creator", "", T0 + 2 * H);
    expect(E.sum(b, "refund")).toBe(6048);
    expect(E.sum(b, "credit")).toBe(500);
  });

  it("no-show only after the start time, refunds token + credit", () => {
    const c = E.acceptRequest(fresh(), T0 + H);
    expect(() => E.reportNoShow(c, T0 + 2 * H)).toThrow(/after the shoot start/);
    const b = E.reportNoShow(c, shootDay);
    expect(b.status).toBe("no_show");
    expect(E.sum(b, "refund")).toBe(6048);
    expect(E.sum(b, "credit")).toBe(500);
  });

  it("disputes hold money until support releases or refunds", () => {
    const d = E.openDispute(toDelivered(fresh()), "Doesn't match brief", shootDay + 4 * H);
    expect(E.heldInEscrow(d)).toBe(6048);
    expect(E.resolveDispute(d, "release", shootDay + 5 * H).status).toBe("completed");
    const r = E.resolveDispute(d, "refund", shootDay + 5 * H);
    expect(r.status).toBe("cancelled");
    expect(E.heldInEscrow(r)).toBe(0);
  });

  it("blocks illegal transitions", () => {
    const b = fresh();
    expect(() => E.approve(b, T0)).toThrow(E.BookingError);
    expect(() => E.deliver(b, { images: ["x"], link: "", note: "" }, T0)).toThrow(E.BookingError);
    expect(() => E.rate(b, "brand", 5)).toThrow(/complete/);
  });
});

describe("contact masking (keeps deals on-platform)", () => {
  it.each([
    ["call me on 98765 43210", "number hidden"],
    ["+91 9876543210", "number hidden"],
    ["mail neha@theloom.in", "email hidden"],
    ["pay me at aarohi@okaxis", "UPI hidden"],
    ["whatsapp me", "••••"],
  ])("masks %s", (text, expected) => {
    const r = E.maskContactInfo(text);
    expect(r.masked).toBe(true);
    expect(r.text).toContain(expected);
  });

  it("leaves normal messages alone", () => {
    expect(E.maskContactInfo("Can we shoot at 11am with 3 outfits?").masked).toBe(false);
  });

  it("masks chat messages and briefs automatically", () => {
    const b = E.sendMessage(fresh(), "creator", "my number is 9876543210", T0).booking;
    expect(b.messages.at(-1)?.text).not.toContain("9876543210");
    const withBrief = fresh({ brief: "ping 9876543210" });
    expect(withBrief.messages.some((m) => m.text.includes("9876543210"))).toBe(false);
  });
});
