import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { Booking, BookingOffer, ChatLine } from "../../types";
import "./deal.css";

type Role = "brand" | "creator";

const OPEN_FOR_PRICE = ["pending", "accepted"];
const STATUS_TEXT: Partial<Record<Booking["status"], string>> = {
  pending: "Negotiating",
  accepted: "Deal agreed",
  in_progress: "Shoot running",
  delivered: "Delivered",
  completed: "Paid",
  filled: "Filled",
  expired: "Expired",
  cancelled: "Cancelled",
  declined: "Declined",
  rejected: "Declined",
  refunded: "Refunded",
  disputed: "Under review",
};

/** "2026-12-12" → "Today" / "13 Dec"; anything else ("Today", "Fri") passes through. */
function prettyDate(d: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const day = new Date(`${d}T00:00:00+05:30`);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (d === today) return "Today";
  return day.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
}

export const openOfferOf = (b: Booking | null) => b?.offers?.find((o) => o.status === "open") || null;
const feeOf = (b: Booking) => b.creatorFee ?? b.money?.creatorFee ?? b.price;

/** What the price means for whoever is looking at it: the brand's all-in total, or the creator's payout. */
function sideAmounts(b: Booking, fee: number, role: Role) {
  const brandFee = Math.round(fee * (b.brandFeeRate ?? 0.08));
  const commission = Math.round(fee * (b.commissionRate ?? 0.15));
  return role === "brand"
    ? { label: "You pay in total", value: fee + brandFee, token: Math.round((fee + brandFee) * 0.2) }
    : { label: "You receive", value: fee - commission, token: 0 };
}

/**
 * Pinned card at the top of a booking chat: the live agreed price, any open offer with Accept/Counter,
 * and "Change price" so a deal made in the conversation always lands in the booking itself.
 */
export function DealBar({
  booking,
  role,
  onBooking,
}: {
  booking: Booking;
  role: Role;
  onBooking: (b: Booking) => void;
}) {
  const [sheet, setSheet] = useState<null | { counter?: BookingOffer }>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(true);

  const offer = openOfferOf(booking);
  const mineOpen = offer && offer.by === role;
  const theirsOpen = offer && offer.by !== role;
  const canChange = OPEN_FOR_PRICE.includes(booking.status);
  const fee = feeOf(booking);
  const side = sideAmounts(booking, fee, role);

  const act = async (action: "offer/accept" | "offer/withdraw") => {
    setBusy(action);
    setError("");
    try {
      onBooking((await api.bookingAction(booking.id, action)).booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the price");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className={`deal-bar ${open ? "" : "collapsed"}`} aria-label="Booking price">
      <button type="button" className="deal-bar-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="deal-bar-icon">
          <Icon name="wallet" size={14} />
        </span>
        <span className="deal-bar-title">
          <small>
            {booking.deliverable}
            {booking.date ? ` · ${prettyDate(booking.date)}${booking.time ? ` ${booking.time}` : ""}` : ""}
          </small>
          <strong>
            {formatInr(fee)}
            <em className={`deal-chip s-${booking.status}`}>{STATUS_TEXT[booking.status] || booking.status}</em>
          </strong>
        </span>
        <span className="deal-bar-caret">
          <Icon name="chevron" size={14} />
        </span>
      </button>

      {open && (
        <div className="deal-bar-body">
          <div className="deal-bar-split">
            <span>
              <small>{side.label}</small>
              <b>{formatInr(side.value)}</b>
            </span>
            {booking.listPrice && booking.listPrice !== fee ? (
              <span>
                <small>Listed at</small>
                <b className="strike">{formatInr(booking.listPrice)}</b>
              </span>
            ) : null}
          </div>

          {theirsOpen && (
            <div className="deal-offer theirs">
              <p>
                <small>{offer!.by === "brand" ? booking.brandName || "Brand" : booking.creatorName || "Creator"} proposes</small>
                <strong>{formatInr(offer!.amount)}</strong>
                {offer!.note ? <em>“{offer!.note}”</em> : null}
              </p>
              <div>
                <button type="button" className="ghost" disabled={!!busy} onClick={() => setSheet({ counter: offer! })}>
                  Counter
                </button>
                <button type="button" className="solid" disabled={!!busy} onClick={() => void act("offer/accept")}>
                  {busy === "offer/accept" ? "Accepting…" : `Accept ${formatInr(offer!.amount)}`}
                </button>
              </div>
            </div>
          )}
          {mineOpen && (
            <div className="deal-offer mine">
              <p>
                <small>You proposed · waiting for a reply</small>
                <strong>{formatInr(offer!.amount)}</strong>
              </p>
              <div>
                <button type="button" className="ghost" disabled={!!busy} onClick={() => void act("offer/withdraw")}>
                  {busy === "offer/withdraw" ? "Withdrawing…" : "Withdraw"}
                </button>
              </div>
            </div>
          )}
          {!offer && canChange && (
            <button type="button" className="deal-change" onClick={() => setSheet({})}>
              <Icon name="sparkles" size={13} /> {booking.status === "pending" ? "Propose a price" : "Change agreed price"}
            </button>
          )}
          {!canChange && booking.status !== "completed" && (
            <p className="deal-note">
              <Icon name="shield" size={11} /> Locked once the shoot starts
            </p>
          )}
          {error ? <p className="deal-error">{error}</p> : null}
        </div>
      )}

      {sheet && (
        <PriceSheet
          booking={booking}
          role={role}
          counter={sheet.counter}
          onClose={() => setSheet(null)}
          onDone={(b) => {
            onBooking(b);
            setSheet(null);
          }}
        />
      )}
    </section>
  );
}

const NUDGES = [-10, -5, 5, 10];

function PriceSheet({
  booking,
  role,
  counter,
  onClose,
  onDone,
}: {
  booking: Booking;
  role: Role;
  counter?: BookingOffer;
  onClose: () => void;
  onDone: (b: Booking) => void;
}) {
  const current = feeOf(booking);
  const start = counter?.amount ?? current;
  const [amount, setAmount] = useState(String(start));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const value = Number(amount) || 0;
  const list = booking.listPrice ?? current;
  const min = Math.round(list * 0.5);
  const max = list * 3;
  const invalid = value < min ? `Minimum is ${formatInr(min)}` : value > max ? "That's unusually high — check the amount" : "";
  const now = sideAmounts(booking, current, role);
  const next = sideAmounts(booking, value, role);
  const diff = next.value - now.value;
  const tokenDiff = next.token - now.token;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      onDone((await api.bookingAction(booking.id, "offer", { amount: value, note })).booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the price");
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="sheet-layer deal-sheet-layer" onClick={onClose}>
      <div className="bottom-sheet deal-sheet" role="dialog" aria-label="Propose a price" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <small className="deal-sheet-eyebrow">{counter ? "COUNTER OFFER" : booking.status === "accepted" ? "CHANGE AGREED PRICE" : "PROPOSE A PRICE"}</small>
        <h3>{counter ? `They asked ${formatInr(counter.amount)}` : `Now ${formatInr(current)}`}</h3>
        <div className="deal-amount">
          <span>₹</span>
          <input
            inputMode="numeric"
            aria-label="Creator fee"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
            autoFocus
          />
        </div>
        <div className="deal-nudges">
          {NUDGES.map((pct) => (
            <button key={pct} type="button" onClick={() => setAmount(String(Math.max(0, Math.round((value || start) * (1 + pct / 100)))))}>
              {pct > 0 ? "+" : "−"}
              {Math.abs(pct)}%
            </button>
          ))}
          <button type="button" onClick={() => setAmount(String(list))}>
            List {formatInr(list)}
          </button>
        </div>
        <input
          className="deal-note-input"
          placeholder="Add a note (optional) — e.g. adds 2 stories"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="deal-preview">
          <div>
            <span>{next.label}</span>
            <b>
              {formatInr(next.value)}
              {diff !== 0 && value ? <em className={diff > 0 ? "up" : "down"}>{`${diff > 0 ? "+" : "−"}${formatInr(Math.abs(diff))}`}</em> : null}
            </b>
          </div>
          {role === "brand" && booking.status === "accepted" && tokenDiff !== 0 && value ? (
            <div>
              <span>{tokenDiff > 0 ? "Token top-up if accepted" : "Token refunded if accepted"}</span>
              <b>{formatInr(Math.abs(tokenDiff))}</b>
            </div>
          ) : null}
        </div>
        {invalid || error ? <p className="deal-error">{invalid || error}</p> : null}
        <button type="button" className="apply-button" disabled={busy || !value || Boolean(invalid)} onClick={() => void submit()}>
          {busy ? "Sending…" : `Send ${formatInr(value || 0)} to chat`}
        </button>
        <p className="deal-sheet-foot">
          <Icon name="shield" size={11} /> The booking updates only when the other side accepts.
        </p>
      </div>
    </div>,
    document.body,
  );
}

/** A price proposal or deal note rendered inside the conversation. */
export function DealMessage({
  message,
  booking,
  role,
  onBooking,
}: {
  message: ChatLine;
  booking: Booking | null;
  role: Role;
  onBooking: (b: Booking) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (message.kind === "deal") {
    return (
      <div className="deal-note-row">
        <span>
          <Icon name="check" size={11} /> {message.text}
        </span>
      </div>
    );
  }

  const meta = message.meta;
  const offer = booking?.offers?.find((o) => o.id === meta?.offerId);
  const sameBooking = booking && meta?.bookingId === booking.id;
  // The first card of a plain booking request carries no offer: it's the listed price.
  const state = !meta?.offerId ? "request" : (offer?.status ?? (sameBooking ? "countered" : "open"));
  const canAccept = sameBooking && state === "open" && meta?.by && meta.by !== role;

  const accept = async () => {
    if (!booking) return;
    setBusy(true);
    setError("");
    try {
      onBooking((await api.bookingAction(booking.id, "offer/accept")).booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`deal-card ${message.mine ? "mine" : "theirs"} st-${state}`}>
      <small>{message.text}</small>
      <strong>{formatInr(meta?.amount ?? 0)}</strong>
      <span className="deal-card-state">
        {state === "request"
          ? "Booking request"
          : state === "accepted"
            ? "Accepted"
            : state === "countered"
              ? "Replaced"
              : state === "declined"
                ? "Declined"
              : message.mine
                ? "Waiting for reply"
                : "Open offer"}
      </span>
      {canAccept && (
        <button type="button" disabled={busy} onClick={() => void accept()}>
          {busy ? "Accepting…" : "Accept this price"}
        </button>
      )}
      {error ? <p className="deal-error">{error}</p> : null}
    </div>
  );
}
