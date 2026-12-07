// Orbitly payment protection — pure rules shared by the booking routes (no I/O here, fully unit-tested).
//
// Money model (demo payments until Razorpay is wired):
//   Brand pays a 20% token → held in escrow, never sent to the creator up front. New bookings pay it after
//   the creator accepts and both sides confirm the final details (see "confirmation" below).
//   The balance is paid when the brand approves the delivered content (or auto-approved after 72h).
//   The platform keeps the brand fee + the creator commission, both taken from what it already holds,
//   so paying the creator outside the app saves nobody money.
import { randomInt } from "node:crypto";
import { nanoid } from "nanoid";
import type { Booking, BookingOffer, BookingPayment, BookingTerms, Handshake, Role } from "../db/types.js";

export const TOKEN_RATE = 0.2;
/** Paid in three parts: 20% token on booking, 40% when the shoot ends, the last 40% when the content is approved. */
export const SHOOT_RATE = 0.4;
export const REVISIONS_INCLUDED = 1;
export const CHECKIN_RADIUS_M = 150;
export const HOUR = 60 * 60 * 1000;
export const AUTO_APPROVE_MS = 72 * HOUR;
export const RESPONSE_WINDOW_MS = { instant: 15 * 60 * 1000, scheduled: 24 * HOUR } as const;
export const MIN_OFFER_RATE = 0.5;
/** Before accepting, a creator may suggest their own price this many times. */
export const MAX_CREATOR_COUNTERS = 2;
export const HANDSHAKE_MAX_ATTEMPTS = 5;
/** After "Shoot done" the brand has this long to confirm before it confirms itself. */
export const CONFIRM_WINDOW_MS = 2 * HOUR;
/** The creator is reminded this long before the content is due. */
export const DUE_REMINDER_MS = 3 * HOUR;
export const MAX_DUE_MS = 7 * 24 * HOUR;
export const EXTEND_DUE_MS = 24 * HOUR;
export const MAX_DUE_EXTENSIONS = 3;
/** After the creator accepts: time to confirm the details and pay the token before the booking lapses. */
export const CONFIRM_DEADLINE_MS = { instant: 30 * 60 * 1000, scheduled: 48 * HOUR } as const;
/** GST on the platform fee, which is quoted GST-inclusive. */
export const GST_RATE = 0.18;

export class EscrowError extends Error {
  status = 400;
  /** Set when a check-in is rejected for being too far from the shoot spot. */
  distanceM?: number;
}
const deny = (message: string): never => {
  throw new EscrowError(message);
};

/** Fees drop the more a brand and creator work together in the app (rewarding repeat bookings). */
export function feeTier(completedTogether: number) {
  if (completedTogether >= 2) return { brandFeeRate: 0.03, commissionRate: 0.05, tier: "Partner" as const };
  if (completedTogether === 1) return { brandFeeRate: 0.05, commissionRate: 0.1, tier: "Repeat" as const };
  return { brandFeeRate: 0.08, commissionRate: 0.15, tier: "First booking" as const };
}

export function quote(creatorFee: number, rates: { brandFeeRate: number; commissionRate: number }) {
  const fee = Math.round(creatorFee);
  const brandFee = Math.round(fee * rates.brandFeeRate);
  const total = fee + brandFee;
  const token = Math.round(total * TOKEN_RATE);
  const commission = Math.round(fee * rates.commissionRate);
  // The platform fee already includes GST; this is the tax part of it, shown on receipts.
  const gst = Math.round((brandFee * GST_RATE) / (1 + GST_RATE));
  return { creatorFee: fee, brandFee, gst, total, token, balance: total - token, commission, payout: fee - commission };
}

export const formatInr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

const pay = (kind: BookingPayment["kind"], amount: number, label: string, now: number): BookingPayment => ({
  id: nanoid(10),
  kind,
  amount: Math.round(amount),
  label,
  at: new Date(now).toISOString(),
  method: "demo",
});

const sumOf = (b: Booking, ...kinds: BookingPayment["kind"][]) =>
  (b.payments || []).filter((p) => kinds.includes(p.kind)).reduce((t, p) => t + p.amount, 0);

/** Money the platform currently holds for this booking. */
export function heldInEscrow(b: Booking) {
  return sumOf(b, "token", "topup", "balance") - sumOf(b, "refund", "payout", "cancellation_fee");
}

/** Keeps exactly 20% of the current total in escrow (demo top-up or refund of the difference). */
export function trueUpToken(b: Booking, now: number, label = "agreed price"): Booking {
  if (awaitingConfirm(b)) {
    // Nothing is paid yet: only the price changes.
    const q0 = quote(b.creatorFee ?? b.price, { brandFeeRate: b.brandFeeRate ?? 0, commissionRate: b.commissionRate ?? 0 });
    return { ...b, price: q0.total };
  }
  const q = quote(b.creatorFee ?? b.price, { brandFeeRate: b.brandFeeRate ?? 0, commissionRate: b.commissionRate ?? 0 });
  const held = heldInEscrow(b);
  const payments = [...(b.payments || [])];
  if (q.token > held) payments.push(pay("topup", q.token - held, `Token top-up for ${label}`, now));
  if (q.token < held) payments.push(pay("refund", held - q.token, `Token difference refunded (${label})`, now));
  return { ...b, price: q.total, payments };
}

/** The three parts of the brand's total and the creator's share released when the shoot ends. */
export function stagesOf(q: { total: number; token: number; payout: number }) {
  const afterShoot = Math.round(q.total * (TOKEN_RATE + SHOOT_RATE));
  return {
    shootPayment: Math.max(0, afterShoot - q.token),
    finalPayment: q.total - Math.max(afterShoot, q.token),
    tokenRelease: Math.round(q.payout * TOKEN_RATE),
  };
}

export function moneyOf(b: Booking) {
  const q = quote(b.creatorFee ?? b.price, { brandFeeRate: b.brandFeeRate ?? 0, commissionRate: b.commissionRate ?? 0 });
  const direct = sumOf(b, "direct");
  const paid = sumOf(b, "token", "topup", "balance") + direct;
  return {
    ...q,
    paid,
    held: heldInEscrow(b),
    balanceDue: Math.max(0, q.total - paid),
    refunded: sumOf(b, "refund"),
    paidOut: sumOf(b, "payout", "cancellation_fee"),
    direct,
    commissionDue: sumOf(b, "commission_due"),
    ...stagesOf(q),
  };
}

// ── creation ─────────────────────────────────────────

/** The lowest price a brand may offer: the creator's own minimum if they set one, else half the list price. */
export function minOfferFor(listPrice: number, minPrice?: number | null) {
  if (minPrice && minPrice > 0) return Math.min(Math.round(minPrice), listPrice);
  return Math.ceil(listPrice * MIN_OFFER_RATE);
}

export function newBookingMoney(input: {
  listPrice: number;
  offerAmount?: number | null;
  completedTogether: number;
  now: number;
  bookingType: "instant" | "scheduled";
  role?: Role;
  /** The creator's own minimum for this package. */
  minPrice?: number | null;
  /** Pay the token after acceptance and confirmed details instead of with the request. */
  payLater?: boolean;
}) {
  const { listPrice, offerAmount, completedTogether, now } = input;
  const minOffer = minOfferFor(listPrice, input.minPrice);
  if (offerAmount != null && offerAmount < minOffer) deny(`Minimum offer for this creator is ${formatInr(minOffer)}`);
  const rates = feeTier(completedTogether);
  const creatorFee = offerAmount ?? listPrice;
  const q = quote(creatorFee, rates);
  const offers: BookingOffer[] =
    offerAmount != null
      ? [{ id: nanoid(8), by: "brand", amount: offerAmount, note: "Opening offer", at: new Date(now).toISOString(), status: "open" }]
      : [];
  return {
    listPrice,
    ...(input.minPrice ? { minPrice: minOffer } : {}),
    creatorFee,
    brandFeeRate: rates.brandFeeRate,
    commissionRate: rates.commissionRate,
    price: q.total,
    offers,
    payments: input.payLater ? [] : [pay("token", q.token, `Booking token (${TOKEN_RATE * 100}%) · held in escrow`, now)],
    ...(input.payLater ? { confirm: { version: 0 } } : {}),
    revisionsUsed: 0,
    revisionsIncluded: REVISIONS_INCLUDED,
    expiresAt: new Date(now + RESPONSE_WINDOW_MS[input.bookingType]).toISOString(),
  } satisfies Partial<Booking>;
}

// ── negotiation ──────────────────────────────────────

const openOffer = (b: Booking) => (b.offers || []).find((o) => o.status === "open");

/** How many prices the creator has suggested before accepting (withdrawn and declined ones count). */
export const creatorCounters = (b: Booking) => (b.offers || []).filter((o) => o.by === "creator" && (!b.acceptedAt || o.at <= b.acceptedAt)).length;

export function makeOffer(b: Booking, by: Role, amount: number, note: string, now: number): Booking {
  if (b.status !== "pending" && b.status !== "accepted") deny("The price can't change once the shoot has started");
  const list = b.listPrice ?? b.creatorFee ?? b.price;
  const floor = minOfferFor(list, b.minPrice);
  if (amount < floor) deny(`Minimum price is ${formatInr(floor)}`);
  if (amount > list * 3) deny("That offer is unusually high — check the amount");
  if (b.status === "pending" && by === "creator" && creatorCounters(b) >= MAX_CREATOR_COUNTERS)
    deny(`You've suggested a price ${MAX_CREATOR_COUNTERS} times. Accept or decline this request.`);
  const offers = (b.offers || []).map((o) => (o.status === "open" ? { ...o, status: "countered" as const } : o));
  offers.push({ id: nanoid(8), by, amount: Math.round(amount), note: note.trim(), at: new Date(now).toISOString(), status: "open" });
  // A new price restarts the clock for the other side: minutes for an instant booking, a day otherwise.
  const window = b.bookingType === "instant" ? RESPONSE_WINDOW_MS.instant : RESPONSE_WINDOW_MS.scheduled;
  return b.status === "pending" ? { ...b, offers, expiresAt: new Date(now + window).toISOString() } : { ...b, offers };
}

/** Withdraw your own open offer. */
export function withdrawOffer(b: Booking, by: Role): Booking {
  const offer = openOffer(b);
  if (!offer || offer.by !== by) deny("You have no open offer to withdraw");
  return { ...b, offers: (b.offers || []).map((o) => (o.id === offer!.id ? { ...o, status: "countered" as const } : o)) };
}

/**
 * Before the deal, the brand turns down the creator's price. The request stays open at the brand's
 * price, so the creator can accept it or (if they have rounds left) suggest another price.
 */
export function declineOffer(b: Booking, by: Role, now: number): Booking {
  const offer = openOffer(b);
  if (b.status !== "pending") deny("This request is no longer open");
  if (!offer || offer.by === by) deny("There's no price to decline");
  const window = b.bookingType === "instant" ? RESPONSE_WINDOW_MS.instant : RESPONSE_WINDOW_MS.scheduled;
  return {
    ...b,
    offers: (b.offers || []).map((o) => (o.id === offer!.id ? { ...o, status: "declined" as const } : o)),
    expiresAt: new Date(now + window).toISOString(),
  };
}

/**
 * The other side accepts the open offer. The creator fee becomes the offer and the token is trued up
 * (demo top-up or refund) so escrow always holds exactly 20% of the new total.
 */
export function acceptOffer(b: Booking, by: Role, now: number): Booking {
  const offer = openOffer(b);
  if (!offer) deny("There's no open offer to accept");
  if (offer!.by === by) deny("Wait for the other side to respond to your offer");
  if (b.status !== "pending" && b.status !== "accepted") deny("This booking is no longer open for offers");
  const trued = trueUpToken({ ...b, creatorFee: Math.round(offer!.amount) }, now);
  return {
    ...trued,
    offers: (b.offers || []).map((o) => (o.id === offer!.id ? { ...o, status: "accepted" as const } : o)),
    status: "accepted",
    acceptedAt: b.acceptedAt || new Date(now).toISOString(),
    ...(b.status === "pending" ? confirmWindow(b, now) : {}),
    handshake: awaitingConfirm(b) ? b.handshake : b.handshake ?? newHandshake("start", now),
  };
}

// ── group requests ───────────────────────────────────

/**
 * A request sent to several creators holds one token. It lives on one member; when that member
 * closes while others are still open, or another member accepts, the payments move across.
 */
export function moveToken(from: Booking, to: Booking, now: number): [Booking, Booking] {
  const moving = (from.payments || []).filter((p) => ["token", "topup", "refund"].includes(p.kind));
  if (!moving.length) return [from, to];
  const moved = { ...to, payments: [...(to.payments || []), ...moving.map((p) => ({ ...p, label: `${p.label} · group request` }))] };
  const rest = (from.payments || []).filter((p) => !moving.includes(p));
  return [{ ...from, payments: rest }, trueUpToken(moved, now, "this creator's price")];
}

/** Closes a group member because `winnerId` accepted. */
export function fill(b: Booking, winnerId: string): Booking {
  if (b.status !== "pending") return b;
  return { ...b, status: "filled", filledBy: winnerId, closedReason: "Another creator accepted first" };
}

// ── acceptance / expiry ──────────────────────────────

export function accept(b: Booking, now: number): Booking {
  if (b.status !== "pending") deny("Booking already reviewed");
  if (openOffer(b)?.by === "creator") deny("You have a counter-offer out — wait for the brand to respond");
  if (openOffer(b)?.by === "brand") return acceptOffer(b, "creator", now);
  const offers = (b.offers || []).map((o) => (o.status === "open" ? { ...o, status: "accepted" as const } : o));
  if (awaitingConfirm(b)) return { ...b, offers, status: "accepted", acceptedAt: new Date(now).toISOString(), ...confirmWindow(b, now) };
  return { ...b, offers, status: "accepted", acceptedAt: new Date(now).toISOString(), handshake: newHandshake("start", now) };
}

// ── confirmation (after acceptance, before payment) ──
//
// The creator accepts → the brand sends the final details → the creator agrees (or asks for changes)
// → the brand pays the token → the booking is confirmed and the shoot can start.

/** True while a pay-after-acceptance booking still needs its details confirmed and token paid. */
export const awaitingConfirm = (b: Pick<Booking, "confirm">) => Boolean(b.confirm && !b.confirm.paidAt);

function confirmWindow(b: Booking, now: number): Partial<Booking> {
  if (!b.confirm) return {};
  return { confirm: { ...b.confirm, deadlineAt: new Date(now + CONFIRM_DEADLINE_MS[b.bookingType === "instant" ? "instant" : "scheduled"]).toISOString() } };
}

const needsConfirmStep = (b: Booking) => {
  if (!awaitingConfirm(b)) deny("This booking is already confirmed");
  if (b.status !== "accepted") deny("The creator hasn't accepted this booking yet");
};

/** The brand sends (or re-sends) the final details. Any earlier agreement is cleared. */
export function sendTerms(b: Booking, terms: BookingTerms, now: number): Booking {
  needsConfirmStep(b);
  if (!terms.deliverables.length) deny("Add at least one deliverable");
  const c = b.confirm!;
  return {
    ...b,
    revisionsIncluded: terms.revisions,
    confirm: { ...c, terms, version: c.version + 1, sentAt: new Date(now).toISOString(), creatorAgreedAt: undefined, changesNote: undefined, changesAt: undefined },
  };
}

/** The creator agrees to the version they were shown. */
export function agreeTerms(b: Booking, version: number, now: number): Booking {
  needsConfirmStep(b);
  const c = b.confirm!;
  if (!c.sentAt || !c.terms) deny("The brand hasn't sent the final details yet");
  if (version !== c.version) deny("The brand changed the details — check them again");
  return { ...b, confirm: { ...c, creatorAgreedAt: new Date(now).toISOString(), changesNote: undefined, changesAt: undefined } };
}

/** The creator asks for changes; the brand edits and sends again. */
export function askTermChanges(b: Booking, note: string, now: number): Booking {
  needsConfirmStep(b);
  const c = b.confirm!;
  if (!c.sentAt) deny("The brand hasn't sent the final details yet");
  if (!note.trim()) deny("Say what should change");
  return { ...b, confirm: { ...c, creatorAgreedAt: undefined, changesNote: note.trim().slice(0, 500), changesAt: new Date(now).toISOString() } };
}

/** Both sides agreed: the brand pays the token, which confirms the booking and issues the start code. */
export function payToken(b: Booking, now: number): Booking {
  needsConfirmStep(b);
  const c = b.confirm!;
  if (!c.creatorAgreedAt) deny("Wait for the creator to agree to the details");
  const q = quote(b.creatorFee ?? b.price, { brandFeeRate: b.brandFeeRate ?? 0, commissionRate: b.commissionRate ?? 0 });
  const payments = [...(b.payments || [])];
  if (q.token > 0) payments.push(pay("token", q.token, `Booking token (${TOKEN_RATE * 100}%) · held in escrow`, now));
  return { ...b, price: q.total, payments, confirm: { ...c, paidAt: new Date(now).toISOString() }, handshake: newHandshake("start", now) };
}

/** Accepted but never confirmed and paid in time: the booking lapses (nothing was charged). */
export function expireUnconfirmed(b: Booking, now: number): Booking {
  if (b.status !== "accepted" || !awaitingConfirm(b) || !b.confirm?.deadlineAt || Date.parse(b.confirm.deadlineAt) > now) return b;
  return { ...b, status: "expired", closedReason: "The details weren't confirmed and paid in time" };
}

const refundAll = (b: Booking, label: string, now: number): BookingPayment[] => {
  const held = heldInEscrow(b);
  return held > 0 ? [...(b.payments || []), pay("refund", held, label, now)] : b.payments || [];
};

export function decline(b: Booking, now: number, reason = "Creator declined"): Booking {
  if (b.status !== "pending") deny("Booking already reviewed");
  return { ...b, status: "rejected", payments: refundAll(b, "Full token refund — creator declined", now), closedReason: reason };
}

export function expireIfDue(b: Booking, now: number): Booking {
  if (b.status !== "pending" || !b.expiresAt || new Date(b.expiresAt).getTime() > now) return b;
  return {
    ...b,
    status: "expired",
    payments: refundAll(b, "Full token refund — no response in time", now),
    closedReason: "Creator didn't respond in time",
  };
}

// ── shoot day ────────────────────────────────────────

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
export function distanceM(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Creator proves they're at the shoot spot. GPS error (capped at 500 m) widens the window. */
export function checkIn(b: Booking, fix: { lat: number; lon: number; accuracy: number }, now: number): Booking {
  if (b.status !== "accepted") deny("Check-in opens once the booking is accepted");
  if (awaitingConfirm(b)) deny("Confirm the details and pay the token first");
  if (!b.geo) return { ...b, checkIn: { at: new Date(now).toISOString(), ...fix, distanceM: 0 } };
  const d = Math.round(distanceM(fix, b.geo));
  const allowed = CHECKIN_RADIUS_M + Math.min(Math.max(0, fix.accuracy), 500);
  if (d > allowed) {
    const err = new EscrowError(
      `You're ${d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${d} m`} from the shoot spot. Check-in opens within ${CHECKIN_RADIUS_M} m.`,
    );
    err.distanceM = d;
    throw err;
  }
  return { ...b, checkIn: { at: new Date(now).toISOString(), ...fix, distanceM: d } };
}

// ── journey to the shoot spot ────────────────────────

const CITY_KMH = 22;
const ROAD_FACTOR = 1.35;

export function startJourney(b: Booking, now: number): Booking {
  if (b.status !== "accepted" || awaitingConfirm(b)) deny("You can start the trip once the booking is confirmed");
  if (b.journey?.arrivedAt) return b;
  return { ...b, journey: { ...(b.journey || {}), startedAt: b.journey?.startedAt || new Date(now).toISOString() } };
}

/** A live GPS point from the creator on the way. Distance and ETA are measured to the shoot pin. */
export function pingJourney(b: Booking, fix: { lat: number; lon: number; accuracy: number }, now: number): Booking {
  if (!b.journey) deny("Start the trip first");
  if (!["accepted", "in_progress"].includes(b.status)) return b;
  const at = new Date(now).toISOString();
  const journey = { ...b.journey!, last: { ...fix, at } };
  if (b.geo) {
    const d = Math.round(distanceM(fix, b.geo));
    journey.distanceM = d;
    journey.etaMin = Math.max(1, Math.round(((d * ROAD_FACTOR) / 1000 / CITY_KMH) * 60));
    if (!journey.arrivedAt && d <= CHECKIN_RADIUS_M + Math.min(Math.max(0, fix.accuracy), 200)) {
      journey.arrivedAt = at;
      journey.etaMin = 0;
    }
  }
  return { ...b, journey };
}

export function setBalanceMode(b: Booking, mode: "app" | "direct"): Booking {
  if (!["accepted", "in_progress", "delivered"].includes(b.status)) deny("Choose how to pay before the content is approved");
  return { ...b, balanceMode: mode };
}

// ── shoot codes ──────────────────────────────────────
//
// One code each time, always read out by the brand and typed in by the creator.
// Start: the creator types the brand's start code → the shoot starts.
// End: the creator taps "Shoot done" and says when the content will be ready, then types the brand's end
// code → the shoot is confirmed (or it confirms itself after 2h). That holds the 40% shoot payment and
// releases the creator's token share. The content follows on its due date (deliver → approve).

const otherSide = (r: Role): Role => (r === "brand" ? "creator" : "brand");
const shootCode = () => String(randomInt(100000, 1000000));

export function newHandshake(phase: Handshake["phase"], now: number): Handshake {
  const brand = shootCode();
  let creator = shootCode();
  while (creator === brand) creator = shootCode();
  return { phase, codes: { brand, creator }, enteredBy: {}, attempts: { brand: 0, creator: 0 }, issuedAt: new Date(now).toISOString() };
}

/** Makes sure an accepted booking has a start code, and a shoot marked done has an end code. */
export function ensureHandshake(b: Booking, now: number): Booking {
  if (b.status === "accepted" && awaitingConfirm(b)) return b;
  if (b.status === "accepted" && b.handshake?.phase !== "start") return { ...b, handshake: newHandshake("start", now) };
  if (b.status === "in_progress" && b.wrappedAt && !b.shotAt && b.handshake?.phase !== "end")
    return { ...b, handshake: newHandshake("end", now) };
  return b;
}

/** The brand sees its code; the creator only sees whether they've entered it. */
export function viewHandshake(h: Handshake, role: Role) {
  return {
    phase: h.phase,
    myCode: role === "brand" ? h.codes.brand : "",
    iEntered: Boolean(h.enteredBy[role]),
    theyEntered: Boolean(h.enteredBy[otherSide(role)]),
    attemptsLeft: Math.max(0, HANDSHAKE_MAX_ATTEMPTS - h.attempts.creator),
    wrapAt: h.wrapAt,
  };
}

/** True once the creator has tapped "Shoot done" (older bookings kept it on the end-code handshake). */
export const isWrapped = (b: Booking) => Boolean(b.wrappedAt || b.handshake?.wrapAt);

/** The creator says the shoot is done and when the content will be ready; the brand confirms next. */
export function markShootDone(b: Booking, now: number, dueAt?: number): Booking {
  if (b.status !== "in_progress") deny("The shoot hasn't started yet");
  if (b.shotAt) deny("The shoot is already closed");
  const due = dueAt ?? now;
  if (!Number.isFinite(due) || due < now - 60_000 || due > now + MAX_DUE_MS) deny("Pick when the content will be ready (within 7 days)");
  return {
    ...b,
    wrappedAt: b.wrappedAt || new Date(now).toISOString(),
    contentDueAt: new Date(Math.max(due, now)).toISOString(),
    dueReminderSentAt: undefined,
    handshake: b.handshake?.phase === "end" ? b.handshake : newHandshake("end", now),
  };
}

/** The brand confirms the shoot is done: the 40% shoot payment is held and the creator's token share released. */
export function confirmShoot(b: Booking, now: number): Booking {
  if (b.status !== "in_progress") deny("The shoot isn't running");
  if (b.shotAt) return b;
  if (!isWrapped(b)) deny("The creator hasn't marked the shoot as done yet");
  return finishShoot(b, now);
}

/** Raw footage handed over at the shoot: the brand approves on the spot and the booking closes. */
export function finishOnSpot(b: Booking, now: number): Booking {
  if (!["in_progress", "delivered"].includes(b.status)) deny("The shoot isn't running");
  if (!isWrapped(b) && !b.shotAt) deny("The creator hasn't marked the shoot as done yet");
  return approve(b.shotAt ? b : finishShoot(b, now), now, false, "Final payment — footage handed over at the shoot");
}

/** The content is late: the brand gives the creator one more day. */
export function extendDue(b: Booking, now: number): Booking {
  if (b.status !== "in_progress" || !b.shotAt) deny("There's no content due right now");
  if ((b.dueExtensions ?? 0) >= MAX_DUE_EXTENSIONS) deny("You've already given more time 3 times — raise an issue instead");
  const due = Math.max(b.contentDueAt ? Date.parse(b.contentDueAt) : now, now) + EXTEND_DUE_MS;
  return { ...b, contentDueAt: new Date(due).toISOString(), dueExtensions: (b.dueExtensions ?? 0) + 1, dueReminderSentAt: undefined };
}

/** Confirms the shoot by itself 2h after "Shoot done" if the brand didn't. */
export function autoConfirmIfDue(b: Booking, now: number): Booking {
  if (b.status !== "in_progress" || b.shotAt || !b.wrappedAt) return b;
  return now - Date.parse(b.wrappedAt) >= CONFIRM_WINDOW_MS ? finishShoot(b, now) : b;
}

/** Marks the "content due soon" reminder as sent once it's within 3h of the due time. */
export function dueReminderIfDue(b: Booking, now: number): Booking {
  if (b.status !== "in_progress" || !b.shotAt || !b.contentDueAt || b.dueReminderSentAt) return b;
  const left = Date.parse(b.contentDueAt) - now;
  return left <= DUE_REMINDER_MS && left > 0 ? { ...b, dueReminderSentAt: new Date(now).toISOString() } : b;
}

/**
 * The creator types the code the brand read out. Wrong codes count against a 5-try limit and come back
 * with `matched: false` so the caller can persist the attempt. A match starts the shoot (start code) or
 * confirms it (end code).
 */
export function verifyHandshake(b: Booking, role: Role, code: string, now: number) {
  const ready = ensureHandshake(b, now);
  const h = ready.handshake;
  const live =
    h &&
    ((h.phase === "start" && ready.status === "accepted") ||
      (h.phase === "end" && ready.status === "in_progress" && isWrapped(ready) && !ready.shotAt));
  if (!h || !live) deny("There's no shoot code to enter right now");
  if (role !== "creator") deny("Read your code to the creator — they type it in");
  const left = (n: number) => HANDSHAKE_MAX_ATTEMPTS - n;
  if (!h!.enteredBy.creator) {
    if (h!.attempts.creator >= HANDSHAKE_MAX_ATTEMPTS) deny("Too many wrong codes. Ask the brand for a new code.");
    if (code.replace(/\D/g, "") !== h!.codes.brand) {
      const attempts = { ...h!.attempts, creator: h!.attempts.creator + 1 };
      return { booking: { ...ready, handshake: { ...h!, attempts } }, matched: false, attemptsLeft: left(attempts.creator) };
    }
  }
  const at = h!.enteredBy.creator || new Date(now).toISOString();
  const next: Booking = { ...ready, handshake: { ...h!, enteredBy: { ...h!.enteredBy, creator: at } } };
  const booking: Booking = h!.phase === "start" ? { ...next, status: "in_progress", startedAt: at } : finishShoot(next, now);
  return {
    booking,
    matched: true,
    attemptsLeft: left(h!.attempts.creator),
  };
}

/** The brand gets a new code (e.g. after the creator used up their tries). */
export function refreshHandshakeCode(b: Booking, role: Role, now: number): Booking {
  const ready = ensureHandshake(b, now);
  const h = ready.handshake;
  if (!h || !["accepted", "in_progress"].includes(ready.status) || ready.shotAt) deny("There's no shoot code to refresh");
  if (role !== "brand") deny("Ask the brand for a new code");
  if (h!.enteredBy.creator) deny("Your code was already confirmed");
  return { ...ready, handshake: { ...h!, codes: { ...h!.codes, brand: shootCode() }, attempts: { ...h!.attempts, creator: 0 } } };
}

/** "Bandra West, Mumbai" → "Mumbai": what the creator sees before accepting. */
export function areaOf(location: string) {
  const parts = location.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : location.trim();
}

// ── delivery & approval ──────────────────────────────

/** Shoot confirmed: charge the 40% shoot payment (held) and release the creator's token share. */
export function finishShoot(b: Booking, now: number): Booking {
  const m = moneyOf(b);
  const payments = [...(b.payments || [])];
  const charge = Math.min(m.shootPayment, m.balanceDue);
  if (charge > 0) payments.push(pay("balance", charge, "Shoot payment (40%) — held until the content is approved", now));
  const pct = Math.round((b.commissionRate ?? 0) * 100);
  if (m.tokenRelease > 0) payments.push(pay("payout", m.tokenRelease, `Token share released to the creator (minus ${pct}% commission)`, now));
  return { ...b, payments, shotAt: new Date(now).toISOString() };
}

export function deliver(b: Booking, d: { link?: string; note?: string }, now: number): Booking {
  if (b.status !== "in_progress") deny("Start the shoot before submitting content");
  if (!b.shotAt && b.startedAt && !/^remote/i.test(b.location || "")) {
    if (!isWrapped(b)) deny("Tap Shoot done first");
    b = finishShoot(b, now);
  }
  if (!d.link?.trim() && !d.note?.trim()) deny("Add a link to the content or a short note");
  return {
    ...b,
    status: "delivered",
    delivery: { at: new Date(now).toISOString(), link: d.link?.trim() || undefined, note: d.note?.trim() || undefined },
    deliveredAt: new Date(now).toISOString(),
    autoApproveAt: new Date(now + AUTO_APPROVE_MS).toISOString(),
  };
}

export function requestRevision(b: Booking, note: string, now: number): Booking {
  if (b.status !== "delivered") deny("You can request changes once content is delivered");
  if ((b.revisionsUsed ?? 0) >= (b.revisionsIncluded ?? REVISIONS_INCLUDED))
    deny("All included revisions are used — approve, or raise an issue if the brief wasn't met");
  if (!note.trim()) deny("Tell the creator what to change");
  return {
    ...b,
    status: "in_progress",
    revisionsUsed: (b.revisionsUsed ?? 0) + 1,
    revisionNote: note.trim(),
    autoApproveAt: undefined,
    // The creator gets a day for the changes.
    contentDueAt: b.shotAt ? new Date(now + EXTEND_DUE_MS).toISOString() : b.contentDueAt,
    dueReminderSentAt: undefined,
    lastRevisionAt: new Date(now).toISOString(),
  };
}

/** Brand approves → the last payment is charged (demo) and the creator gets the rest of the fee minus commission. */
export function approve(b: Booking, now: number, auto = false, balanceLabel?: string): Booking {
  if (b.status !== "delivered" && !(b.status === "in_progress" && !auto)) deny("Nothing to approve yet");
  const m = moneyOf(b);
  const released = sumOf(b, "payout");
  const payments = [...(b.payments || [])];
  const commissionPct = Math.round((b.commissionRate ?? 0) * 100);
  if (b.balanceMode === "direct" && !auto) {
    // Brand paid the creator outside Orbitly. Orbitly keeps its fees from the token it holds;
    // whatever is left goes to the creator, and a shortfall becomes a minus balance they owe.
    if (m.balanceDue > 0) payments.push(pay("direct", m.balanceDue, "Balance paid directly to the creator", now));
    const net = m.payout - m.balanceDue - released;
    if (net > 0) payments.push(pay("payout", net, `Rest of payout from escrow (fee minus ${commissionPct}% commission)`, now));
    if (net < 0) payments.push(pay("commission_due", -net, "Commission owed — balance was paid directly", now));
  } else {
    if (m.balanceDue > 0)
      payments.push(
        pay("balance", m.balanceDue, balanceLabel || (auto ? "Final payment auto-charged after 72h" : "Final payment on approval"), now),
      );
    const rest = m.payout - released;
    if (rest > 0) payments.push(pay("payout", rest, released ? `Rest of creator payout (fee minus ${commissionPct}% commission)` : `Creator payout (fee minus ${commissionPct}% commission)`, now));
  }
  return { ...b, status: "completed", payments, completedAt: new Date(now).toISOString(), autoApproved: auto || undefined };
}

export function autoApproveIfDue(b: Booking, now: number): Booking {
  if (b.status !== "delivered" || !b.autoApproveAt || new Date(b.autoApproveAt).getTime() > now) return b;
  return approve(b, now, true);
}

// ── cancellations ────────────────────────────────────

export function shootTime(b: Booking) {
  const t = new Date(`${b.date}T${/^\d{2}:\d{2}/.test(b.time || "") ? b.time!.slice(0, 5) : "10:00"}:00+05:30`).getTime();
  return Number.isFinite(t) ? t : Date.now();
}

/**
 * Who gets the held token when someone cancels:
 *  - before acceptance, or a brand cancelling 24h+ ahead → full refund
 *  - a brand cancelling inside 24h → 50% of the token compensates the creator, rest refunded
 *  - the creator cancelling → full refund to the brand
 */
export function cancellationOutcome(b: Booking, by: Role, now: number) {
  const held = heldInEscrow(b);
  if (b.status === "pending" || by === "creator" || shootTime(b) - now >= 24 * HOUR)
    return { refund: held, toCreator: 0, rule: by === "creator" ? "Creator cancelled — full refund" : "Full refund" };
  const toCreator = Math.round(held * 0.5);
  return { refund: held - toCreator, toCreator, rule: "Cancelled within 24h of the shoot — 50% of the token goes to the creator" };
}

export function cancel(b: Booking, by: Role, reason: string, now: number): Booking {
  if (!["pending", "accepted"].includes(b.status))
    deny(b.status === "in_progress" || b.status === "delivered" ? "The shoot has started — raise an issue instead" : "This booking is already closed");
  const o = cancellationOutcome(b, by, now);
  const payments = [...(b.payments || [])];
  if (o.toCreator > 0) payments.push(pay("cancellation_fee", o.toCreator, "Late-cancellation compensation to creator", now));
  if (o.refund > 0) payments.push(pay("refund", o.refund, o.rule, now));
  return {
    ...b,
    status: "cancelled",
    payments,
    cancel: { by, reason: reason.trim() || "No reason given", at: new Date(now).toISOString() },
    closedReason: `${by === "brand" ? "Brand" : "Creator"} cancelled`,
  };
}

// ── closing a started shoot by agreement ─────────────

/** One side asks to end a started shoot early; nothing moves until the other side agrees. */
export function requestClose(b: Booking, by: Role, reason: string, now: number): Booking {
  if (["pending", "accepted"].includes(b.status)) deny("This booking hasn't started — cancel it instead");
  if (!["in_progress", "delivered"].includes(b.status)) deny("This booking is already closed");
  if (b.closeRequest && b.closeRequest.by !== by) deny("The other side already asked to close — respond to their request");
  return { ...b, closeRequest: { by, reason: reason.trim() || "No reason given", at: new Date(now).toISOString() } };
}

/** The other side agrees (held money goes back to the brand) or declines (the shoot carries on). */
export function respondClose(b: Booking, by: Role, agree: boolean, now: number): Booking {
  const req = b.closeRequest;
  if (!req) deny("There is no close request on this booking");
  if (agree && req!.by === by) deny("Waiting for the other side to agree");
  if (!agree) return { ...b, closeRequest: undefined };
  if (!["in_progress", "delivered"].includes(b.status)) deny("This booking is already closed");
  const held = heldInEscrow(b);
  const payments = [...(b.payments || [])];
  if (held > 0) payments.push(pay("refund", held, "Closed by agreement — held payment refunded", now));
  return {
    ...b,
    status: "cancelled",
    payments,
    closeRequest: undefined,
    autoApproveAt: undefined,
    cancel: { by: req!.by, reason: req!.reason, at: new Date(now).toISOString() },
    closedReason: "Closed by agreement",
  };
}

// ── disputes ─────────────────────────────────────────

export function openDispute(b: Booking, by: Role, reason: string, now: number): Booking {
  if (!["accepted", "in_progress", "delivered"].includes(b.status)) deny("Issues can be raised on active bookings only");
  if (!reason.trim()) deny("Describe the issue");
  return {
    ...b,
    statusBeforeDispute: b.status,
    status: "disputed",
    autoApproveAt: undefined,
    dispute: { by, reason: reason.trim(), at: new Date(now).toISOString() },
  };
}

/** Orbitly support decision (demo button for now): refund the brand or release payment to the creator. */
export function resolveDispute(b: Booking, outcome: "refund" | "release", now: number): Booking {
  if (b.status !== "disputed" || !b.dispute) deny("No open issue on this booking");
  if (outcome === "release") {
    const done = approve({ ...b, status: "delivered" }, now);
    return { ...done, dispute: { ...b.dispute!, resolution: "Released to creator", resolvedAt: new Date(now).toISOString() } };
  }
  return {
    ...b,
    status: "refunded",
    payments: refundAll(b, "Refunded after support review", now),
    dispute: { ...b.dispute!, resolution: "Refunded to brand", resolvedAt: new Date(now).toISOString() },
    closedReason: "Refunded after review",
  };
}

/** Time-based rules; call whenever bookings are read. */
export function applyTimeRules(b: Booking, now: number): Booking {
  return ensureHandshake(dueReminderIfDue(autoConfirmIfDue(autoApproveIfDue(expireUnconfirmed(expireIfDue(b, now), now), now), now), now), now);
}

// ── chat safety ──────────────────────────────────────

const PATTERNS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email hidden]"],
  [/\b[\w.-]{2,}@(?:ok\w+|ybl|ibl|axl|paytm|upi|apl|icici|sbi|hdfcbank|kotak|axisbank)\b/gi, "[UPI hidden]"],
  [/(\+?91[\s-]?)?\b[6-9](?:[\s-]?\d){9}\b/g, "[number hidden]"],
  [/\b(whats\s?app|wa\.me|telegram|t\.me|gpay|phonepe|paytm)\b/gi, "[off-app contact hidden]"],
];

/** Hides phone numbers, emails, UPI IDs and off-app contact hints in chat before a booking completes. */
export function maskContactInfo(text: string) {
  let masked = text;
  for (const [re, label] of PATTERNS) masked = masked.replace(re, label);
  return { text: masked, masked: masked !== text };
}
