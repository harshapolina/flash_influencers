import type React from "react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { distanceKm, formatAccuracy, formatDistance, locatePrecisely } from "../../lib/location";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import type { Booking, BookingStatus } from "../../types";
import { DemoCheckout } from "./DemoCheckout";
import "./bookings.css";

type Role = "brand" | "creator";

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "Awaiting creator",
  accepted: "Confirmed",
  rejected: "Declined",
  declined: "Declined",
  in_progress: "Shoot in progress",
  delivered: "Content delivered",
  completed: "Completed",
  expired: "Expired",
  cancelled: "Cancelled",
  disputed: "Under review",
  refunded: "Refunded",
};

const STEPS: { key: string; label: string; done: (b: Booking) => boolean }[] = [
  { key: "req", label: "Requested", done: () => true },
  { key: "ok", label: "Confirmed", done: (b) => Boolean(b.acceptedAt) || ["accepted", "in_progress", "delivered", "completed"].includes(b.status) },
  { key: "shoot", label: "Shoot", done: (b) => Boolean(b.startedAt) },
  { key: "review", label: "Review", done: (b) => Boolean(b.deliveredAt) },
  { key: "paid", label: "Paid", done: (b) => b.status === "completed" },
];

const CLOSED: BookingStatus[] = ["rejected", "declined", "expired", "cancelled", "refunded", "completed"];
const inr = (n?: number) => formatInr(Math.round(n ?? 0));
const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
const hoursLeft = (iso?: string) => {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "now";
  const h = Math.floor(ms / 3600000);
  return h >= 1 ? `${h}h ${Math.floor((ms % 3600000) / 60000)}m` : `${Math.max(1, Math.round(ms / 60000))} min`;
};

type Panel = "offer" | "cancel" | "dispute" | "deliver" | "revision" | "pay" | null;

/** One place to follow and act on a booking — the same sheet for brand and creator, actions differ by role. */
export function BookingDetailSheet({
  bookingId,
  role,
  onClose,
  onChat,
  onChanged,
}: {
  bookingId: string;
  role: Role;
  onClose: () => void;
  onChat?: (threadId: string) => void;
  onChanged?: (b: Booking) => void;
}) {
  useOrbitOverlay();
  const [b, setB] = useState<Booking | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  const [otp, setOtp] = useState<{ code: string; expiresAt: string } | null>(null);
  const [otpInput, setOtpInput] = useState("");
  const [gpsNote, setGpsNote] = useState("");

  const load = useCallback(async () => {
    try {
      const { booking } = await api.getBooking(bookingId);
      setB(booking);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load booking");
    }
  }, [bookingId]);

  useEffect(() => {
    void load();
    const t = window.setInterval(load, 8000);
    return () => window.clearInterval(t);
  }, [load]);

  const run = async (label: string, fn: () => Promise<{ booking: Booking }>, done?: string) => {
    setBusy(label);
    setError("");
    setNotice("");
    try {
      const { booking } = await fn();
      setB(booking);
      onChanged?.(booking);
      setPanel(null);
      if (done) setNotice(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy("");
    }
  };

  if (!b) {
    return createPortal(
      <div className="sheet-layer" onClick={onClose}>
        <div className="bottom-sheet ob-sheet" onClick={(e) => e.stopPropagation()}>
          <div className="sheet-handle" />
          <p className="ob-small center">{error || "Loading booking…"}</p>
        </div>
      </div>,
      document.body,
    );
  }

  const m = b.money;
  const openOffer = b.offers?.find((o) => o.status === "open");
  const theirOffer = openOffer && openOffer.by !== role;
  const closed = CLOSED.includes(b.status);
  const peer = role === "brand" ? b.creatorName || "Creator" : b.brandName || "Brand";
  const revisionsLeft = (b.revisionsIncluded ?? 1) - (b.revisionsUsed ?? 0);

  const checkIn = async () => {
    setBusy("checkin");
    setError("");
    setGpsNote("Getting a precise GPS fix…");
    try {
      const fix = await locatePrecisely((f) => setGpsNote(`GPS ${formatAccuracy(f.accuracy)} — improving…`), { targetM: 25, maxWaitMs: 12000 })
        .promise;
      setGpsNote(
        b.geo ? `You're ${formatDistance(distanceKm(fix, b.geo))} from the shoot pin (${formatAccuracy(fix.accuracy)})` : "",
      );
      await run("checkin", () => api.bookingAction(b.id, "check-in", fix), "Checked in — ask the brand for the start OTP.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't get your location");
      setBusy("");
    }
  };

  // ── what each side should do next ──
  let next: React.ReactNode = null;
  if (role === "creator") {
    if (b.status === "pending")
      next = (
        <NextCard tone="act" title={theirOffer ? `${peer} offered ${inr(openOffer!.amount)}` : `New request from ${peer}`}
          body={`Token of ${inr(m?.token)} is already secured in escrow. Respond within ${hoursLeft(b.expiresAt)}.`}>
          <div className="ob-row-btns">
            <button className="apply-button" disabled={!!busy} type="button"
              onClick={() => run("accept", () => (theirOffer ? api.bookingAction(b.id, "offer/accept") : api.acceptBooking(b.id)), "You're booked!")}>
              {busy === "accept" ? "Accepting…" : `Accept ${inr(theirOffer ? openOffer!.amount : b.creatorFee)}`}
            </button>
            <button className="ob-ghost" type="button" onClick={() => setPanel("offer")}>Counter</button>
          </div>
          <button className="ob-link danger" type="button" disabled={!!busy}
            onClick={() => run("decline", () => api.declineBooking(b.id), "Declined — the brand was refunded.")}>
            Decline request
          </button>
        </NextCard>
      );
    else if (b.status === "accepted")
      next = b.checkIn || !b.geo ? (
        <NextCard tone="act" title={b.otpIssued ? "Enter the start OTP" : "Waiting for the start OTP"}
          body={b.otpIssued ? `${peer} has your 6-digit code. It expires in ${hoursLeft(b.startOtpExpiresAt)}.` : `Ask ${peer} to generate the code once you're together.`}>
          <div className="ob-otp-entry">
            <input inputMode="numeric" maxLength={6} placeholder="••••••" value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))} aria-label="Start OTP" />
            <button className="apply-button" type="button" disabled={otpInput.length < 6 || !!busy}
              onClick={() => run("otp", () => api.verifyBookingStart(b.id, otpInput), "Shoot started!").then(() => setOtpInput(""))}>
              {busy === "otp" ? "Checking…" : "Start shoot"}
            </button>
          </div>
        </NextCard>
      ) : (
        <NextCard tone="act" title="Check in when you arrive" body={`Your GPS must be within 150 m of the shoot pin: ${b.location}.`}>
          <button className="apply-button" type="button" disabled={!!busy} onClick={checkIn}>
            {busy === "checkin" ? "Locating…" : "I've arrived — check in"}
          </button>
          {gpsNote && <p className="ob-small">{gpsNote}</p>}
          <a className="ob-link" href={`https://www.google.com/maps/dir/?api=1&destination=${b.geo.lat},${b.geo.lon}`} target="_blank" rel="noreferrer">
            Get directions
          </a>
        </NextCard>
      );
    else if (b.status === "in_progress")
      next = (
        <NextCard tone="act" title={b.revisionNote ? "Revision requested" : "Submit your content"}
          body={b.revisionNote ? `“${b.revisionNote}”` : "Share the final link. Payment releases when the brand approves, or automatically after 72h."}>
          <button className="apply-button" type="button" onClick={() => setPanel("deliver")}>Submit content</button>
        </NextCard>
      );
    else if (b.status === "delivered")
      next = <NextCard tone="wait" title="Waiting for approval" body={`Auto-approves in ${hoursLeft(b.autoApproveAt)} if ${peer} doesn't respond — you'll be paid ${inr(m?.payout)}.`} />;
    else if (b.status === "completed")
      next = <NextCard tone="done" title={`${inr(m?.payout)} paid to you`} body={`Fee ${inr(b.creatorFee)} minus ${Math.round((b.commissionRate ?? 0) * 100)}% Orbitly commission.`} />;
  } else {
    if (b.status === "pending")
      next = theirOffer ? (
        <NextCard tone="act" title={`${peer} countered with ${inr(openOffer!.amount)}`} body={openOffer!.note || "Accept to confirm the booking, or send another offer."}>
          <div className="ob-row-btns">
            <button className="apply-button" type="button" disabled={!!busy}
              onClick={() => run("acceptoffer", () => api.bookingAction(b.id, "offer/accept"), "Deal agreed — booking confirmed.")}>
              {busy === "acceptoffer" ? "Accepting…" : `Accept ${inr(openOffer!.amount)}`}
            </button>
            <button className="ob-ghost" type="button" onClick={() => setPanel("offer")}>Counter</button>
          </div>
        </NextCard>
      ) : (
        <NextCard tone="wait" title={`Waiting for ${peer}`} body={`Your ${inr(m?.held)} token is held safely. If ${peer} doesn't respond in ${hoursLeft(b.expiresAt)}, it's refunded in full.`} />
      );
    else if (b.status === "accepted")
      next = b.geo && !b.checkIn ? (
        <NextCard tone="wait" title={`Waiting for ${peer} to arrive`} body="The start OTP unlocks once their GPS confirms they're at the shoot spot." />
      ) : (
        <NextCard tone="act" title={otp ? "Share this code in person" : `${peer} is ready to start`}
          body={otp ? `Valid until ${when(otp.expiresAt)}. Only share it face to face.` : b.checkIn ? `Checked in ${formatDistance((b.checkIn.distanceM || 0) / 1000)} from the pin.` : "Generate the start OTP when you're together."}>
          {otp ? (
            <div className="ob-otp-code" aria-label={`Start code ${otp.code}`}>
              {otp.code.split("").map((d, i) => <span key={i}>{d}</span>)}
            </div>
          ) : (
            <button className="apply-button" type="button" disabled={!!busy}
              onClick={async () => {
                setBusy("otp");
                setError("");
                try {
                  const data = await api.issueBookingStartOtp(b.id);
                  setOtp({ code: data.code, expiresAt: data.expiresAt });
                  setB(data.booking);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Could not generate OTP");
                } finally {
                  setBusy("");
                }
              }}>
              {busy === "otp" ? "Generating…" : "Generate start OTP"}
            </button>
          )}
        </NextCard>
      );
    else if (b.status === "in_progress")
      next = <NextCard tone="wait" title="Shoot in progress" body={`${peer} will submit the content here for your review.`} />;
    else if (b.status === "delivered")
      next = (
        <NextCard tone="act" title="Review the content" body={`Approve to pay the ${inr(m?.balanceDue)} balance. Auto-approves in ${hoursLeft(b.autoApproveAt)}.`}>
          {b.delivery?.link && (
            <a className="ob-delivery" href={b.delivery.link} target="_blank" rel="noreferrer">
              <Icon name="link" size={14} /> {b.delivery.link}
            </a>
          )}
          {b.delivery?.note && <p className="ob-quote">“{b.delivery.note}”</p>}
          <button className="apply-button" type="button" onClick={() => setPanel("pay")}>
            Approve & pay {inr(m?.balanceDue)}
          </button>
          <button className="ob-ghost" type="button" disabled={revisionsLeft <= 0} onClick={() => setPanel("revision")}>
            {revisionsLeft > 0 ? `Request changes (${revisionsLeft} left)` : "No revisions left"}
          </button>
        </NextCard>
      );
    else if (b.status === "completed")
      next = (
        <NextCard tone="done" title="All done" body={b.autoApproved ? "Auto-approved after 72 hours." : `You paid ${inr(m?.paid)} in total.`}>
          <div className="ob-stars" role="radiogroup" aria-label="Rate the creator">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-label={`${n} stars`} className={(b.rating ?? 0) >= n ? "on" : ""}
                onClick={() => run("rate", () => api.bookingAction(b.id, "rate", { rating: n }), "Thanks for rating!")}>
                <Icon name="star" size={20} fill={(b.rating ?? 0) >= n} />
              </button>
            ))}
          </div>
        </NextCard>
      );
  }
  if (b.status === "disputed")
    next = (
      <NextCard tone="warn" title="Under review by Orbitly support" body={`“${b.dispute?.reason}” — payment is frozen until support decides (usually within 24h).`}>
        <p className="ob-small">Demo: act as support</p>
        <div className="ob-row-btns">
          <button className="ob-ghost" type="button" disabled={!!busy} onClick={() => run("resolve", () => api.bookingAction(b.id, "resolve", { outcome: "refund" }), "Brand refunded.")}>Refund brand</button>
          <button className="ob-ghost" type="button" disabled={!!busy} onClick={() => run("resolve", () => api.bookingAction(b.id, "resolve", { outcome: "release" }), "Payment released.")}>Release to creator</button>
        </div>
      </NextCard>
    );
  if (["rejected", "declined", "expired", "cancelled", "refunded"].includes(b.status))
    next = <NextCard tone="closed" title={STATUS_LABEL[b.status]} body={`${b.closedReason || ""}${m && m.refunded ? ` · ${inr(m.refunded)} refunded to the brand` : ""}${m && m.paidOut && b.status === "cancelled" ? ` · ${inr(m.paidOut)} paid to the creator` : ""}`} />;

  return createPortal(
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet ob-sheet ob-tall" role="dialog" aria-label={`Booking ${b.id}`} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span className="ob-eyebrow">#{b.id} · {b.bookingType === "instant" ? "INSTANT" : "SCHEDULED"}</span>
            <h2>{b.deliverable}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>

        <div className="ob-headline">
          <div>
            <small>{role === "brand" ? "CREATOR" : "BRAND"}</small>
            <strong>{peer}</strong>
          </div>
          <span className={`ob-status s-${b.status}`}>{STATUS_LABEL[b.status]}</span>
        </div>

        {!["rejected", "declined", "expired", "cancelled", "refunded"].includes(b.status) && (
          <ol className="ob-steps" aria-label="Progress">
            {STEPS.map((s) => (
              <li key={s.key} className={s.done(b) ? "done" : ""}>
                <i>{s.done(b) ? <Icon name="check" size={10} /> : null}</i>
                <span>{s.label}</span>
              </li>
            ))}
          </ol>
        )}

        {next}
        {notice && <p className="ob-notice"><Icon name="check" size={13} /> {notice}</p>}
        {error && <p className="booking-error">{error}</p>}

        {m && (
          <section className="ob-card">
            <div className="ob-card-head">
              <Icon name="shield" size={15} />
              <strong>Payment protection</strong>
            </div>
            {role === "brand" ? (
              <>
                <Line label="Creator fee" value={inr(b.creatorFee)} />
                <Line label={`Platform fee (${Math.round((b.brandFeeRate ?? 0) * 100)}%)`} value={inr(m.brandFee)} />
                <Line label="Total" value={inr(m.total)} strong />
                <Line label="Paid so far" value={inr(m.paid)} />
                <Line label="Held in escrow" value={inr(m.held)} />
                {!closed && <Line label="Due on approval" value={inr(m.balanceDue)} />}
                {m.refunded > 0 && <Line label="Refunded to you" value={`+${inr(m.refunded)}`} pos />}
              </>
            ) : (
              <>
                <Line label="Your fee" value={inr(b.creatorFee)} />
                <Line label={`Orbitly commission (${Math.round((b.commissionRate ?? 0) * 100)}%)`} value={`−${inr(m.commission)}`} />
                <Line label="You receive" value={inr(m.payout)} strong />
                <Line label="Secured in escrow now" value={inr(m.held)} />
                {m.paidOut > 0 && <Line label="Paid to you" value={`+${inr(m.paidOut)}`} pos />}
              </>
            )}
            <p className="ob-small">
              <Icon name="shield" size={11} /> The token stays with Orbitly until the work is approved — never paid out up front.
              Repeat bookings together get lower fees.
            </p>
          </section>
        )}

        <section className="ob-card">
          <Line label="When" value={`${b.date}${b.time ? ` · ${b.time}` : ""}`} />
          <Line label="Where" value={b.location} />
          {b.geo && <Line label="Shoot pin" value={`${b.geo.lat.toFixed(5)}, ${b.geo.lon.toFixed(5)}`} />}
          {b.checkIn && <Line label="Checked in" value={`${when(b.checkIn.at)} · ${formatDistance((b.checkIn.distanceM || 0) / 1000)} from pin`} />}
          {b.brief && <Line label="Brief" value={b.brief} />}
          {(b.offers?.length ?? 0) > 0 && (
            <div className="ob-offers">
              {b.offers!.map((o) => (
                <p key={o.id} className={o.status}>
                  <span>{o.by === role ? "You" : peer} · {inr(o.amount)}</span>
                  <small>{o.status === "open" ? "Open" : o.status === "accepted" ? "Accepted" : "Countered"}</small>
                </p>
              ))}
            </div>
          )}
        </section>

        {(b.payments?.length ?? 0) > 0 && (
          <details className="ob-ledger">
            <summary>Payment history ({b.payments!.length})</summary>
            {b.payments!.map((p) => (
              <Line key={p.id} label={`${p.label} · ${when(p.at)}`} value={`${p.kind === "refund" ? "+" : ""}${inr(p.amount)}`} pos={p.kind === "refund"} />
            ))}
            <p className="ob-small">Demo payments — Razorpay will process these live.</p>
          </details>
        )}

        <div className="ob-footer-actions">
          {b.threadId && onChat && (
            <button className="ob-ghost" type="button" onClick={() => onChat(b.threadId!)}>
              <Icon name="message" size={14} /> Message {peer.split(" ")[0]}
            </button>
          )}
          {["pending", "accepted"].includes(b.status) && (
            <button className="ob-link danger" type="button" onClick={() => setPanel("cancel")}>Cancel booking</button>
          )}
          {["accepted", "in_progress", "delivered"].includes(b.status) && (
            <button className="ob-link" type="button" onClick={() => setPanel("dispute")}>Report an issue</button>
          )}
        </div>
      </div>

      {panel === "offer" && (
        <OfferPanel role={role} current={openOffer?.amount ?? b.creatorFee ?? 0} min={Math.round((b.listPrice ?? b.creatorFee ?? 0) * 0.5)} busy={!!busy}
          onClose={() => setPanel(null)} error={error}
          onSubmit={(amount, note) => run("offer", () => api.bookingAction(b.id, "offer", { amount, note }), `Offer of ${inr(amount)} sent.`)} />
      )}
      {panel === "cancel" && (
        <CancelPanel booking={b} role={role} busy={!!busy} error={error} onClose={() => setPanel(null)}
          onConfirm={(reason) => run("cancel", () => api.bookingAction(b.id, "cancel", { reason }), "Booking cancelled.")} />
      )}
      {panel === "dispute" && (
        <TextPanel title="Report an issue" hint="Payment is frozen while Orbitly support reviews it." placeholder="What went wrong?" cta="Submit to support"
          busy={!!busy} error={error} onClose={() => setPanel(null)}
          onSubmit={(reason) => run("dispute", () => api.bookingAction(b.id, "dispute", { reason }), "Support will review within 24h.")} />
      )}
      {panel === "revision" && (
        <TextPanel title="Request changes" hint={`${revisionsLeft} revision${revisionsLeft === 1 ? "" : "s"} included.`} placeholder="What should change?" cta="Send to creator"
          busy={!!busy} error={error} onClose={() => setPanel(null)}
          onSubmit={(note) => run("revision", () => api.bookingAction(b.id, "revision", { note }), "Revision requested.")} />
      )}
      {panel === "deliver" && (
        <DeliverPanel busy={!!busy} error={error} onClose={() => setPanel(null)}
          onSubmit={(link, note) => run("deliver", () => api.bookingAction(b.id, "deliver", { link, note }), "Submitted for approval.")} />
      )}
      {panel === "pay" && m && (
        <DemoCheckout amount={m.balanceDue} title="Pay balance & approve" subtitle={`${peer} receives ${inr(m.payout)} after commission.`}
          onCancel={() => setPanel(null)}
          onPaid={() => run("approve", () => api.bookingAction(b.id, "approve"), "Approved and paid — booking complete.")} />
      )}
    </div>,
    document.body,
  );
}

function NextCard({ tone, title, body, children }: { tone: "act" | "wait" | "done" | "warn" | "closed"; title: string; body?: string; children?: React.ReactNode }) {
  return (
    <section className={`ob-next ${tone}`}>
      <small>{tone === "act" ? "YOUR MOVE" : tone === "wait" ? "IN PROGRESS" : tone === "done" ? "COMPLETE" : tone === "warn" ? "ON HOLD" : "CLOSED"}</small>
      <strong>{title}</strong>
      {body && <p>{body}</p>}
      {children}
    </section>
  );
}

function Line({ label, value, strong, pos }: { label: string; value: string; strong?: boolean; pos?: boolean }) {
  return (
    <div className={`ob-line ${strong ? "strong" : ""}`}>
      <span>{label}</span>
      <b className={pos ? "pos" : ""}>{value}</b>
    </div>
  );
}

function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-layer ob-panel-layer" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="bottom-sheet ob-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <h2>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

function OfferPanel({ role, current, min, busy, error, onClose, onSubmit }: {
  role: Role; current: number; min: number; busy: boolean; error: string; onClose: () => void; onSubmit: (amount: number, note: string) => void;
}) {
  const [amount, setAmount] = useState(String(Math.round(role === "creator" ? current * 1.1 : current * 0.95)));
  const [note, setNote] = useState("");
  const value = Number(amount.replace(/\D/g, "")) || 0;
  return (
    <Panel title={role === "creator" ? "Counter offer" : "Make an offer"} onClose={onClose}>
      <label className="ob-label" htmlFor="ob-offer">YOUR PRICE</label>
      <div className="ob-amount">
        <span>₹</span>
        <input id="ob-offer" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} autoFocus />
      </div>
      <p className="ob-small">Current {inr(current)} · minimum {inr(min)}</p>
      <label className="ob-label" htmlFor="ob-offer-note">NOTE (OPTIONAL)</label>
      <textarea id="ob-offer-note" className="ob-textarea" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What's included at this price?" />
      {error && <p className="booking-error">{error}</p>}
      <button className="apply-button" type="button" disabled={busy || value < min} onClick={() => onSubmit(value, note)}>
        {busy ? "Sending…" : `Send ${inr(value)}`}
      </button>
    </Panel>
  );
}

function CancelPanel({ booking, role, busy, error, onClose, onConfirm }: {
  booking: Booking; role: Role; busy: boolean; error: string; onClose: () => void; onConfirm: (reason: string) => void;
}) {
  const [outcome, setOutcome] = useState<{ refund: number; toCreator: number; rule: string } | null>(null);
  const [reason, setReason] = useState("");
  useEffect(() => {
    api.cancelPreview(booking.id).then((r) => setOutcome(r.outcome)).catch(() => setOutcome(null));
  }, [booking.id]);
  return (
    <Panel title="Cancel booking?" onClose={onClose}>
      {outcome ? (
        <section className="ob-card">
          <Line label={role === "brand" ? "Refund to you" : "Refund to brand"} value={inr(outcome.refund)} strong />
          {outcome.toCreator > 0 && <Line label={role === "brand" ? "Paid to creator" : "Paid to you"} value={inr(outcome.toCreator)} />}
          <p className="ob-small">{outcome.rule}</p>
        </section>
      ) : (
        <p className="ob-small">Checking the cancellation policy…</p>
      )}
      <label className="ob-label" htmlFor="ob-cancel-reason">REASON</label>
      <textarea id="ob-cancel-reason" className="ob-textarea" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Let them know why" />
      {error && <p className="booking-error">{error}</p>}
      <button className="apply-button ob-danger" type="button" disabled={busy || !outcome} onClick={() => onConfirm(reason)}>
        {busy ? "Cancelling…" : "Cancel booking"}
      </button>
      <button className="ob-ghost" type="button" onClick={onClose}>Keep booking</button>
    </Panel>
  );
}

function TextPanel({ title, hint, placeholder, cta, busy, error, onClose, onSubmit }: {
  title: string; hint: string; placeholder: string; cta: string; busy: boolean; error: string; onClose: () => void; onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  return (
    <Panel title={title} onClose={onClose}>
      <p className="ob-small">{hint}</p>
      <textarea className="ob-textarea" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} autoFocus />
      {error && <p className="booking-error">{error}</p>}
      <button className="apply-button" type="button" disabled={busy || text.trim().length < 3} onClick={() => onSubmit(text.trim())}>
        {busy ? "Sending…" : cta}
      </button>
    </Panel>
  );
}

function DeliverPanel({ busy, error, onClose, onSubmit }: { busy: boolean; error: string; onClose: () => void; onSubmit: (link: string, note: string) => void }) {
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const linkOk = !link.trim() || /^https?:\/\/\S+$/i.test(link.trim());
  return (
    <Panel title="Submit content" onClose={onClose}>
      <label className="ob-label" htmlFor="ob-link">POST OR DRIVE LINK</label>
      <div className="ob-search">
        <Icon name="link" size={15} />
        <input id="ob-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://instagram.com/reel/…" />
      </div>
      {!linkOk && <p className="booking-error">Enter a full link starting with https://</p>}
      <label className="ob-label" htmlFor="ob-note">NOTE FOR THE BRAND</label>
      <textarea id="ob-note" className="ob-textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Caption, hashtags, posting time…" />
      {error && <p className="booking-error">{error}</p>}
      <button className="apply-button" type="button" disabled={busy || !linkOk || (!link.trim() && !note.trim())} onClick={() => onSubmit(link.trim(), note.trim())}>
        {busy ? "Submitting…" : "Submit for approval"}
      </button>
    </Panel>
  );
}
