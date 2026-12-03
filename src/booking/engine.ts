// Booking engine: pure, UI-free rules for the brand ↔ creator booking lifecycle.
// Every function takes the current booking and returns a new one (never mutates),
// and throws BookingError when an action is not allowed in the current state.

export type Party = "brand" | "creator";

export type BookingStatus =
  | "requested" // brand paid the token, waiting for creator
  | "negotiating" // a counter-offer is open in chat
  | "confirmed" // price agreed, address shared with creator
  | "checked_in" // creator arrived, OTP issued to brand
  | "in_progress" // shoot / work started
  | "delivered" // creator submitted content, brand reviewing
  | "revision_requested"
  | "completed" // brand approved + paid balance, creator paid out
  | "declined"
  | "expired"
  | "cancelled"
  | "no_show"
  | "disputed";

export type ShootMode = "onsite" | "remote";

export type Offer = {
  id: string;
  from: Party;
  amount: number; // creator fee in rupees
  note: string;
  status: "open" | "accepted" | "superseded" | "rejected";
  at: number;
};

export type Message = {
  id: string;
  from: Party | "system";
  text: string;
  at: number;
  offerId?: string;
  masked?: boolean;
};

export type Payment = {
  id: string;
  kind: "token" | "balance" | "refund" | "payout" | "cancellation_fee" | "credit" | "transfer_out";
  amount: number;
  at: number;
  label: string;
};

export type Delivery = {
  images: string[];
  link: string;
  note: string;
  at: number;
};

export type Booking = {
  id: string;
  creatorId: number;
  brandName: string;
  packageName: string;
  packageDetail: string;
  revisionsIncluded: number;
  revisionsUsed: number;
  mode: ShootMode;
  shootDate: string; // YYYY-MM-DD
  shootTime: string; // HH:MM
  area: string;
  address: string;
  /** Exact shoot spot (from GPS or map pin) — used for distance and check-in. */
  geo?: { lat: number; lng: number };
  brief: string;
  listPrice: number; // creator's package price
  creatorFee: number; // currently agreed creator fee
  brandFeeRate: number;
  commissionRate: number;
  welcomeOfferApplied: boolean;
  creditApplied: number;
  tokenPaid: number;
  balancePaid: number;
  status: BookingStatus;
  offers: Offer[];
  messages: Message[];
  payments: Payment[];
  otp: string | null;
  otpAttempts: number;
  shippedAt: number | null;
  startedAt: number | null;
  delivery: Delivery | null;
  revisionNote: string;
  createdAt: number;
  respondBy: number;
  deliveredAt: number | null;
  completedAt: number | null;
  closedAt: number | null;
  closedReason: string;
  rating: { brand?: number; creator?: number };
  replacedBy?: string;
  replacementOf?: string;
};

export class BookingError extends Error {}

export const TOKEN_RATE = 0.2;
export const RESPONSE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const AUTO_APPROVE_MS = 72 * 60 * 60 * 1000;
export const LATE_CANCEL_WINDOW_MS = 24 * 60 * 60 * 1000;
export const NO_SHOW_CREDIT = 500;
export const MAX_OTP_ATTEMPTS = 5;

/** Fees drop as a brand and creator keep booking each other through the app. */
export function feeTier(completedTogether: number) {
  if (completedTogether >= 2) return { brandFeeRate: 0.03, commissionRate: 0.05, label: "Loyal pair" };
  if (completedTogether === 1) return { brandFeeRate: 0.05, commissionRate: 0.1, label: "Repeat booking" };
  return { brandFeeRate: 0.08, commissionRate: 0.15, label: "First booking" };
}

export const roundRupee = (n: number) => Math.round(n);

export function brandFee(b: Pick<Booking, "creatorFee" | "brandFeeRate" | "welcomeOfferApplied">) {
  return b.welcomeOfferApplied ? 0 : roundRupee(b.creatorFee * b.brandFeeRate);
}

/** What the brand pays in total (creator fee + platform fee − credit). */
export function brandTotal(b: Booking) {
  return Math.max(0, b.creatorFee + brandFee(b) - b.creditApplied);
}

export function balanceDue(b: Booking) {
  return Math.max(0, brandTotal(b) - b.tokenPaid - b.balancePaid);
}

export function creatorPayout(b: Pick<Booking, "creatorFee" | "commissionRate">) {
  return roundRupee(b.creatorFee * (1 - b.commissionRate));
}

export function sum(b: Booking, kind: Payment["kind"]) {
  return b.payments.filter((p) => p.kind === kind).reduce((t, p) => t + p.amount, 0);
}

/** Money currently held by Orbitly for this booking. */
export function heldInEscrow(b: Booking) {
  const inflow = sum(b, "token") + sum(b, "balance");
  const outflow = sum(b, "refund") + sum(b, "payout") + sum(b, "cancellation_fee") + sum(b, "transfer_out");
  if (b.status === "completed") return 0;
  return Math.max(0, inflow - outflow);
}

export function platformRevenue(b: Booking) {
  if (b.status !== "completed") return 0;
  return brandFee(b) + (b.creatorFee - creatorPayout(b));
}

let counter = 0;
export const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const PHONE = /(\+?91[\s-]?)?\b[6-9](?:[\s-]?\d){9}\b/g;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const UPI = /\b[\w.-]{2,}@(ok\w+|ybl|ibl|axl|paytm|upi|apl|icici|sbi|hdfcbank|axisbank)\b/gi;
const SOCIAL = /\b(whats\s?app|insta\s?dm|dm me|call me on|my number)\b/gi;

/** Hides contact details so deals can't be taken off-platform before payment. */
export function maskContactInfo(text: string) {
  let masked = false;
  const swap = (re: RegExp, label: string) => (input: string) =>
    input.replace(re, () => {
      masked = true;
      return label;
    });
  const out = [
    swap(UPI, "•••• UPI hidden"),
    swap(EMAIL, "•••• email hidden"),
    swap(PHONE, "•••• number hidden"),
    swap(SOCIAL, "••••"),
  ].reduce((acc, fn) => fn(acc), text);
  return { text: out, masked };
}

export function generateOtp(rand: () => number = Math.random) {
  return String(Math.floor(rand() * 9000) + 1000);
}

export function shootStart(b: Pick<Booking, "shootDate" | "shootTime">) {
  return new Date(`${b.shootDate}T${b.shootTime}:00`).getTime();
}

export function isShootDay(b: Booking, now: number) {
  const d = new Date(now);
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return today >= b.shootDate;
}

const ACTIVE: BookingStatus[] = ["confirmed", "checked_in", "in_progress", "delivered", "revision_requested"];
export const isOpen = (s: BookingStatus) => ["requested", "negotiating", ...ACTIVE].includes(s);
export const isActive = (s: BookingStatus) => ACTIVE.includes(s);
export const isClosed = (s: BookingStatus) => !isOpen(s) && s !== "disputed";

function need(b: Booking, allowed: BookingStatus[], action: string) {
  if (!allowed.includes(b.status)) {
    throw new BookingError(`Can't ${action} while booking is ${b.status.replace("_", " ")}`);
  }
}

const sys = (text: string, at: number): Message => ({ id: uid("m"), from: "system", text, at });
const pay = (kind: Payment["kind"], amount: number, label: string, at: number): Payment => ({
  id: uid("p"),
  kind,
  amount: roundRupee(amount),
  label,
  at,
});

export type NewBookingInput = {
  creatorId: number;
  brandName: string;
  packageName: string;
  packageDetail: string;
  revisionsIncluded: number;
  listPrice: number;
  offerAmount: number | null; // null = book at list price
  mode: ShootMode;
  shootDate: string;
  shootTime: string;
  area: string;
  address: string;
  /** Exact shoot spot (from GPS or map pin) — used for distance and check-in. */
  geo?: { lat: number; lng: number };
  brief: string;
  completedTogether: number;
  welcomeOffer: boolean;
  credit: number;
  /** Subscription plans cap the platform fee (Starter 8%, Growth 5%, Scale 0%). */
  planFeeCap?: number;
};

export const PLAN_FEE_CAP = { Starter: 0.08, Growth: 0.05, Scale: 0 } as const;

/** Quote shown before payment. Pure so the composer and createBooking agree exactly. */
export function quote(
  input: Pick<NewBookingInput, "listPrice" | "offerAmount" | "completedTogether" | "welcomeOffer" | "credit" | "planFeeCap">,
) {
  const base = feeTier(input.completedTogether);
  const tier = { ...base, brandFeeRate: Math.min(base.brandFeeRate, input.planFeeCap ?? 1) };
  const creatorFee = input.offerAmount ?? input.listPrice;
  const fee = input.welcomeOffer ? 0 : roundRupee(creatorFee * tier.brandFeeRate);
  const gross = creatorFee + fee;
  const credit = Math.min(input.credit, gross);
  const total = gross - credit;
  const token = roundRupee(total * TOKEN_RATE);
  return { ...tier, creatorFee, fee, credit, total, token, balance: total - token };
}

export function createBooking(input: NewBookingInput, now: number): Booking {
  if (input.offerAmount !== null && input.offerAmount < Math.round(input.listPrice * 0.5)) {
    throw new BookingError("Offer is too low — minimum is 50% of the creator's price");
  }
  if (!input.address.trim() && input.mode === "onsite") {
    throw new BookingError("Add the shoot address");
  }
  const q = quote(input);
  const custom = input.offerAmount !== null && input.offerAmount !== input.listPrice;
  const firstOffer: Offer = {
    id: uid("o"),
    from: "brand",
    amount: q.creatorFee,
    note: custom ? "Custom offer from brand" : "Booked at listed price",
    status: "open",
    at: now,
  };
  return {
    id: `ORB-${Math.floor(10000 + Math.random() * 89999)}`,
    creatorId: input.creatorId,
    brandName: input.brandName,
    packageName: input.packageName,
    packageDetail: input.packageDetail,
    revisionsIncluded: input.revisionsIncluded,
    revisionsUsed: 0,
    mode: input.mode,
    shootDate: input.shootDate,
    shootTime: input.shootTime,
    area: input.area,
    address: input.address,
    geo: input.geo,
    brief: input.brief,
    listPrice: input.listPrice,
    creatorFee: q.creatorFee,
    brandFeeRate: q.brandFeeRate,
    commissionRate: q.commissionRate,
    welcomeOfferApplied: input.welcomeOffer,
    creditApplied: q.credit,
    tokenPaid: q.token,
    balancePaid: 0,
    status: "requested",
    offers: [firstOffer],
    messages: [
      sys(
        `${input.brandName} requested ${input.packageName} for ₹${q.creatorFee.toLocaleString("en-IN")}. Token of ₹${q.token.toLocaleString("en-IN")} is held safely by Orbitly.`,
        now,
      ),
      ...(input.brief.trim()
        ? [{ id: uid("m"), from: "brand" as const, text: maskContactInfo(input.brief).text, at: now }]
        : []),
    ],
    payments: [pay("token", q.token, "Booking token (20%)", now)],
    otp: null,
    otpAttempts: 0,
    shippedAt: null,
    startedAt: null,
    delivery: null,
    revisionNote: "",
    createdAt: now,
    respondBy: now + RESPONSE_WINDOW_MS,
    deliveredAt: null,
    completedAt: null,
    closedAt: null,
    closedReason: "",
    rating: {},
  };
}

export function openOffer(b: Booking) {
  return b.offers.find((o) => o.status === "open") ?? null;
}

/** Creator accepts the request (or the brand's latest offer). */
export function acceptRequest(b: Booking, now: number): Booking {
  need(b, ["requested", "negotiating"], "accept");
  const offer = openOffer(b);
  if (b.status === "negotiating" && offer?.from !== "brand") {
    throw new BookingError("Waiting for the brand to respond to your offer");
  }
  return confirmAt(b, offer ? offer.amount : b.creatorFee, offer?.id ?? null, now, "creator");
}

function confirmAt(b: Booking, amount: number, offerId: string | null, now: number, by: Party): Booking {
  const offers = b.offers.map((o) =>
    o.id === offerId ? { ...o, status: "accepted" as const } : o.status === "open" ? { ...o, status: "superseded" as const } : o,
  );
  let next: Booking = { ...b, offers, creatorFee: amount, status: "confirmed" };
  // If the agreed price dropped below what the token already covers, refund the difference.
  const overpaid = b.tokenPaid - brandTotal(next);
  const payments = [...b.payments];
  if (overpaid > 0) {
    payments.push(pay("refund", overpaid, "Token adjusted to agreed price", now));
    next = { ...next, tokenPaid: b.tokenPaid - overpaid };
  }
  return {
    ...next,
    payments,
    messages: [
      ...b.messages,
      sys(
        `Booking confirmed at ₹${amount.toLocaleString("en-IN")} (${by === "creator" ? "creator" : "brand"} accepted). Address shared with creator.`,
        now,
      ),
    ],
  };
}

export function makeOffer(b: Booking, from: Party, amount: number, note: string, now: number): Booking {
  need(b, ["requested", "negotiating"], "send an offer");
  if (!Number.isFinite(amount) || amount <= 0) throw new BookingError("Enter a valid amount");
  if (amount < Math.round(b.listPrice * 0.5)) throw new BookingError("Offer can't be below 50% of the listed price");
  if (amount > b.listPrice * 3) throw new BookingError("Offer looks too high — check the amount");
  const offer: Offer = { id: uid("o"), from, amount: roundRupee(amount), note: maskContactInfo(note).text, status: "open", at: now };
  return {
    ...b,
    status: "negotiating",
    offers: [...b.offers.map((o) => (o.status === "open" ? { ...o, status: "superseded" as const } : o)), offer],
    messages: [
      ...b.messages,
      { id: uid("m"), from, text: offer.note || `Offer: ${formatINR(offer.amount)}`, at: now, offerId: offer.id },
    ],
  };
}

/** The party who did NOT send the open offer accepts it. */
export function acceptOffer(b: Booking, by: Party, now: number): Booking {
  need(b, ["requested", "negotiating"], "accept an offer");
  const offer = openOffer(b);
  if (!offer) throw new BookingError("No open offer");
  if (offer.from === by) throw new BookingError("You can't accept your own offer");
  return confirmAt(b, offer.amount, offer.id, now, by);
}

export const REPLACEMENT_HOLD_MS = 24 * 60 * 60 * 1000;

/** Declined / expired requests keep the token for 24h so the brand can switch creators in one tap. */
export const awaitingReplacement = (b: Booking) =>
  (b.status === "declined" || b.status === "expired") && heldInEscrow(b) > 0;

export function declineRequest(b: Booking, reason: string, now: number): Booking {
  need(b, ["requested", "negotiating"], "decline");
  return {
    ...b,
    status: "declined",
    closedAt: now,
    closedReason: reason || "Creator is unavailable",
    offers: b.offers.map((o) => (o.status === "open" ? { ...o, status: "rejected" as const } : o)),
    messages: [
      ...b.messages,
      sys(`Creator declined: ${reason || "unavailable"}. Brand can pick a replacement or take a full refund.`, now),
    ],
  };
}

export function expireIfDue(b: Booking, now: number): Booking {
  if (!(b.status === "requested" || b.status === "negotiating") || now < b.respondBy) return b;
  return {
    ...b,
    status: "expired",
    closedAt: now,
    closedReason: "Creator didn't respond within 24 hours",
    offers: b.offers.map((o) => (o.status === "open" ? { ...o, status: "rejected" as const } : o)),
    messages: [...b.messages, sys("Request expired after 24 hours. Pick a replacement or take a full refund.", now)],
  };
}

export function refundHeldToken(b: Booking, now: number, auto = false): Booking {
  if (!awaitingReplacement(b)) throw new BookingError("Nothing to refund");
  const amount = heldInEscrow(b);
  return {
    ...b,
    payments: [...b.payments, pay("refund", amount, auto ? "Auto refund after 24 hours" : "Full refund", now)],
    messages: [...b.messages, sys(`₹${amount.toLocaleString("en-IN")} refunded to the brand's original payment method.`, now)],
  };
}

export function autoRefundIfDue(b: Booking, now: number): Booking {
  if (!awaitingReplacement(b) || !b.closedAt || now - b.closedAt < REPLACEMENT_HOLD_MS) return b;
  return refundHeldToken(b, now, true);
}

/**
 * Moves the held token to a new booking with another creator.
 * Returns the closed original, the new booking, and any top-up the brand still owes (or refund).
 */
export function transferToReplacement(original: Booking, input: NewBookingInput, now: number) {
  if (!awaitingReplacement(original)) throw new BookingError("This booking can't be transferred");
  const held = heldInEscrow(original);
  const fresh = createBooking({ ...input, credit: 0 }, now);
  const needed = fresh.tokenPaid;
  const moved = Math.min(held, needed);
  const topUp = Math.max(0, needed - held);
  const leftover = held - moved;
  const next: Booking = {
    ...fresh,
    replacementOf: original.id,
    payments: [
      pay("token", moved, `Token moved from ${original.id}`, now),
      ...(topUp > 0 ? [pay("token", topUp, "Token top-up", now)] : []),
    ],
  };
  const closed: Booking = {
    ...original,
    replacedBy: next.id,
    payments: [
      ...original.payments,
      pay("transfer_out", moved, `Moved to ${next.id}`, now),
      ...(leftover > 0 ? [pay("refund", leftover, "Difference refunded", now)] : []),
    ],
    messages: [...original.messages, sys(`Token moved to replacement booking ${next.id}.`, now)],
  };
  return { original: closed, replacement: next, topUp, leftover };
}

export function cancelBooking(b: Booking, by: Party, reason: string, now: number): Booking {
  need(b, ["requested", "negotiating", "confirmed"], "cancel");
  const paid = b.tokenPaid;
  const payments = [...b.payments];
  let note: string;
  if (by === "brand" && b.status === "confirmed" && shootStart(b) - now < LATE_CANCEL_WINDOW_MS) {
    const fee = roundRupee(paid * 0.5);
    payments.push(pay("cancellation_fee", fee, "Late cancellation — paid to creator", now));
    payments.push(pay("refund", paid - fee, "Partial refund — late cancellation", now));
    note = `Brand cancelled within 24h of the shoot. ₹${fee.toLocaleString("en-IN")} goes to the creator, ₹${(paid - fee).toLocaleString("en-IN")} refunded.`;
  } else if (by === "creator" && b.status === "confirmed") {
    payments.push(pay("refund", paid, "Full refund — creator cancelled", now));
    payments.push(pay("credit", NO_SHOW_CREDIT, "Sorry credit from Orbitly", now));
    note = `Creator cancelled. Brand refunded ₹${paid.toLocaleString("en-IN")} + ₹${NO_SHOW_CREDIT} credit.`;
  } else {
    payments.push(pay("refund", paid, "Full refund — cancelled", now));
    note = `${by === "brand" ? "Brand" : "Creator"} cancelled. ₹${paid.toLocaleString("en-IN")} refunded in full.`;
  }
  return {
    ...b,
    status: "cancelled",
    closedAt: now,
    closedReason: reason || note,
    offers: b.offers.map((o) => (o.status === "open" ? { ...o, status: "rejected" as const } : o)),
    payments,
    messages: [...b.messages, sys(note, now)],
  };
}

export function reportNoShow(b: Booking, now: number): Booking {
  need(b, ["confirmed"], "report a no-show");
  if (b.mode !== "onsite") throw new BookingError("No-show only applies to on-site shoots");
  if (now < shootStart(b)) throw new BookingError("You can report a no-show after the shoot start time");
  return {
    ...b,
    status: "no_show",
    closedAt: now,
    closedReason: "Creator didn't arrive",
    payments: [
      ...b.payments,
      pay("refund", b.tokenPaid, "Full refund — creator no-show", now),
      pay("credit", NO_SHOW_CREDIT, "No-show credit from Orbitly", now),
    ],
    messages: [...b.messages, sys(`Creator marked as no-show. ₹${b.tokenPaid.toLocaleString("en-IN")} refunded + ₹${NO_SHOW_CREDIT} credit.`, now)],
  };
}

export function checkIn(b: Booking, now: number, rand: () => number = Math.random): Booking {
  need(b, ["confirmed"], "check in");
  if (b.mode !== "onsite") throw new BookingError("Remote bookings don't need check-in");
  if (!isShootDay(b, now)) throw new BookingError("Check-in opens on the shoot day");
  return {
    ...b,
    status: "checked_in",
    otp: generateOtp(rand),
    otpAttempts: 0,
    messages: [...b.messages, sys("Creator has arrived. Brand: share the start code shown in your booking.", now)],
  };
}

export function regenerateOtp(b: Booking, now: number, rand: () => number = Math.random): Booking {
  need(b, ["checked_in"], "refresh the code");
  return { ...b, otp: generateOtp(rand), otpAttempts: 0, messages: [...b.messages, sys("A new start code was generated.", now)] };
}

export function verifyOtp(b: Booking, code: string, now: number): { booking: Booking; ok: boolean; left: number } {
  need(b, ["checked_in"], "start the shoot");
  if (b.otpAttempts >= MAX_OTP_ATTEMPTS) throw new BookingError("Too many attempts — ask the brand to refresh the code");
  if (code.trim() !== b.otp) {
    const attempts = b.otpAttempts + 1;
    return { booking: { ...b, otpAttempts: attempts }, ok: false, left: MAX_OTP_ATTEMPTS - attempts };
  }
  return {
    ok: true,
    left: MAX_OTP_ATTEMPTS,
    booking: {
      ...b,
      status: "in_progress",
      otp: null,
      startedAt: now,
      messages: [...b.messages, sys("Start code verified. Shoot is live.", now)],
    },
  };
}

export function markShipped(b: Booking, now: number): Booking {
  need(b, ["confirmed"], "mark as shipped");
  if (b.mode !== "remote") throw new BookingError("Only remote bookings ship products");
  if (b.shippedAt) throw new BookingError("Already marked as shipped");
  return { ...b, shippedAt: now, messages: [...b.messages, sys("Brand shipped the product to the creator.", now)] };
}

export function startRemote(b: Booking, now: number): Booking {
  need(b, ["confirmed"], "start work");
  if (b.mode !== "remote") throw new BookingError("On-site shoots start with the brand's code");
  if (!b.shippedAt) throw new BookingError("Wait until the brand ships the product");
  return { ...b, status: "in_progress", startedAt: now, messages: [...b.messages, sys("Creator received the product and started work.", now)] };
}

export function deliver(b: Booking, delivery: Omit<Delivery, "at">, now: number): Booking {
  need(b, ["in_progress", "revision_requested"], "submit content");
  if (!delivery.images.length && !delivery.link.trim()) throw new BookingError("Add at least one file or a post link");
  const round = b.status === "revision_requested" ? "Revised content" : "Content";
  return {
    ...b,
    status: "delivered",
    delivery: { ...delivery, note: maskContactInfo(delivery.note).text, at: now },
    deliveredAt: now,
    messages: [...b.messages, sys(`${round} submitted for review. Auto-approves in 72 hours.`, now)],
  };
}

export function requestRevision(b: Booking, note: string, now: number): Booking {
  need(b, ["delivered"], "request a revision");
  if (b.revisionsUsed >= b.revisionsIncluded) throw new BookingError("All included revisions are used");
  if (!note.trim()) throw new BookingError("Tell the creator what to change");
  return {
    ...b,
    status: "revision_requested",
    revisionsUsed: b.revisionsUsed + 1,
    revisionNote: note,
    deliveredAt: null,
    messages: [...b.messages, { id: uid("m"), from: "brand", text: `Revision request: ${maskContactInfo(note).text}`, at: now }],
  };
}

/** Brand approves and pays the balance; creator is paid out. */
export function approve(b: Booking, now: number, auto = false): Booking {
  need(b, ["delivered"], "approve");
  const due = balanceDue(b);
  const payout = creatorPayout(b);
  return {
    ...b,
    status: "completed",
    balancePaid: b.balancePaid + due,
    completedAt: now,
    payments: [
      ...b.payments,
      ...(due > 0 ? [pay("balance", due, auto ? "Balance auto-charged (UPI mandate)" : "Balance payment (80%)", now)] : []),
      pay("payout", payout, "Payout to creator", now),
    ],
    messages: [
      ...b.messages,
      sys(
        `${auto ? "Auto-approved after 72 hours" : "Brand approved the content"}. ₹${payout.toLocaleString("en-IN")} paid out to the creator.`,
        now,
      ),
    ],
  };
}

export function autoApproveIfDue(b: Booking, now: number): Booking {
  if (b.status !== "delivered" || !b.deliveredAt || now - b.deliveredAt < AUTO_APPROVE_MS) return b;
  return approve(b, now, true);
}

export function openDispute(b: Booking, reason: string, now: number): Booking {
  need(b, ["in_progress", "delivered", "revision_requested"], "report a problem");
  if (!reason.trim()) throw new BookingError("Describe the problem");
  return {
    ...b,
    status: "disputed",
    closedReason: reason,
    messages: [...b.messages, sys(`Problem reported: “${reason}”. Money stays held until Orbitly support resolves it (within 24h).`, now)],
  };
}

export function rate(b: Booking, by: Party, stars: number): Booking {
  if (b.status !== "completed") throw new BookingError("You can rate after the booking is complete");
  if (stars < 1 || stars > 5) throw new BookingError("Pick 1–5 stars");
  return { ...b, rating: { ...b.rating, [by]: stars } };
}

export function sendMessage(b: Booking, from: Party, text: string, now: number): { booking: Booking; masked: boolean } {
  if (isClosed(b.status)) throw new BookingError("This booking is closed");
  const clean = text.trim();
  if (!clean) throw new BookingError("Type a message");
  // Contact details stay hidden for the whole booking — calls go through Orbitly's masked line.
  const { text: safe, masked } = maskContactInfo(clean);
  return {
    masked,
    booking: { ...b, messages: [...b.messages, { id: uid("m"), from, text: safe, at: now, masked }] },
  };
}

/** Moves the brand's held token into a new booking with a replacement creator. */
export function replacementInput(
  original: Booking,
  creator: { id: number; price: number },
  completedTogether: number,
): NewBookingInput {
  return {
    creatorId: creator.id,
    brandName: original.brandName,
    packageName: original.packageName,
    packageDetail: original.packageDetail,
    revisionsIncluded: original.revisionsIncluded,
    listPrice: creator.price,
    offerAmount: null,
    mode: original.mode,
    shootDate: original.shootDate,
    shootTime: original.shootTime,
    area: original.area,
    address: original.address,
    geo: original.geo,
    brief: original.brief,
    completedTogether,
    welcomeOffer: original.welcomeOfferApplied,
    credit: 0,
  };
}

/** 0–4 progress step shown in the tracker. */
export function stageIndex(s: BookingStatus) {
  switch (s) {
    case "requested":
    case "negotiating":
      return 0;
    case "confirmed":
      return 1;
    case "checked_in":
    case "in_progress":
      return 2;
    case "delivered":
    case "revision_requested":
    case "disputed":
      return 3;
    case "completed":
      return 4;
    default:
      return 0;
  }
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
  requested: "Awaiting creator",
  negotiating: "Negotiating",
  confirmed: "Confirmed",
  checked_in: "Creator arrived",
  in_progress: "Shoot live",
  delivered: "In review",
  revision_requested: "Revision",
  completed: "Completed",
  declined: "Declined",
  expired: "Expired",
  cancelled: "Cancelled",
  no_show: "No-show",
  disputed: "Under review",
};

export const formatINR = (n: number) => `₹${roundRupee(n).toLocaleString("en-IN")}`;
export const parsePrice = (label: string) => {
  const m = label.replace(/[₹,\s]/g, "").match(/^([\d.]+)([KkLl])?$/);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  return Math.round(m[2]?.toLowerCase() === "k" ? n * 1000 : m[2]?.toLowerCase() === "l" ? n * 100000 : n);
};

/** Orbitly support settles a dispute: release money to the creator, or refund the brand. */
export function resolveDispute(b: Booking, outcome: "release" | "refund", now: number): Booking {
  need(b, ["disputed"], "resolve");
  if (outcome === "release") {
    const reopened: Booking = { ...b, status: "delivered", deliveredAt: b.deliveredAt ?? now };
    if (!reopened.delivery) throw new BookingError("Creator hasn't delivered anything to release");
    const done = approve(reopened, now);
    return { ...done, messages: [...done.messages, sys("Support reviewed the case and released payment to the creator.", now)] };
  }
  const held = heldInEscrow(b);
  return {
    ...b,
    status: "cancelled",
    closedAt: now,
    closedReason: "Refunded after support review",
    payments: [...b.payments, pay("refund", held, "Refund after support review", now)],
    messages: [...b.messages, sys(`Support refunded ${formatINR(held)} to the brand.`, now)],
  };
}
