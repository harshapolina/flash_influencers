import { useEffect, useState } from "react";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { Booking } from "../../types";

type Role = "brand" | "creator";
type Outcome = { refund: number; toCreator: number; rule: string };

/**
 * Ending a booking early.
 *  - Not started yet (requested / booked): cancel straight away; the refund rule is shown first.
 *  - Shoot started: one side asks to close, the other agrees; held money goes back to the brand.
 */
export function CloseBookingPanel({
  booking: b,
  role,
  onBooking,
}: {
  booking: Booking;
  role: Role;
  onBooking: (b: Booking) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const started = b.status === "in_progress" || b.status === "delivered";
  const cancellable = b.status === "accepted" || (b.status === "pending" && role === "brand");
  const peer = role === "brand" ? (b.creatorName || "the creator").split(" ")[0] : b.brandName || "the brand";
  const req = b.closeRequest;
  const held = b.money?.held ?? 0;

  useEffect(() => {
    if (!open || started) return;
    api
      .cancelPreview(b.id)
      .then((r) => setOutcome(r.outcome))
      .catch(() => setOutcome(null));
  }, [open, started, b.id]);

  if (!started && !cancellable) return null;

  const run = async (fn: () => Promise<{ booking: Booking }>) => {
    setBusy(true);
    setError("");
    try {
      const { booking } = await fn();
      setOpen(false);
      setReason("");
      onBooking(booking);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  // The other side asked to close: this is the one decision on screen.
  if (req && req.by !== role)
    return (
      <section className="cb cb-ask" aria-live="polite">
        <div className="cb-ask-head">
          <span>
            <Icon name="close" size={14} />
          </span>
          <div>
            <strong>{role === "brand" ? peer : b.brandName || "The brand"} wants to close this booking</strong>
            {req.reason && req.reason !== "No reason given" ? <small>“{req.reason}”</small> : null}
          </div>
        </div>
        <p className="cb-note">
          {role === "brand"
            ? `If you agree, the shoot ends here and ${formatInr(held)} held by Orbitly is refunded to you.`
            : `If you agree, the shoot ends here and the brand's ${formatInr(held)} held payment is refunded to them.`}
        </p>
        {error ? <p className="booking-error">{error}</p> : null}
        <div className="cb-row">
          <button type="button" className="cb-ghost" disabled={busy} onClick={() => void run(() => api.bookingAction(b.id, "close-respond", { agree: false }))}>
            Keep going
          </button>
          <button type="button" className="cb-danger" disabled={busy} onClick={() => void run(() => api.bookingAction(b.id, "close-respond", { agree: true }))}>
            {busy ? "Closing…" : "Agree & close"}
          </button>
        </div>
      </section>
    );

  // I asked: waiting on them.
  if (req && req.by === role)
    return (
      <section className="cb cb-wait" aria-live="polite">
        <p>
          <Icon name="clock" size={13} /> You asked to close · waiting for {peer} to agree
        </p>
        <button type="button" className="cb-link" disabled={busy} onClick={() => void run(() => api.bookingAction(b.id, "close-respond", { agree: false }))}>
          Withdraw
        </button>
        {error ? <p className="booking-error">{error}</p> : null}
      </section>
    );

  if (!open)
    return (
      <button type="button" className="cb-trigger" onClick={() => setOpen(true)}>
        {started ? "Close this booking" : b.status === "pending" ? "Cancel request" : "Cancel booking"}
      </button>
    );

  const consequence = started
    ? `The shoot has started, so ${peer} has to agree. When they do, ${formatInr(held)} held by Orbitly ${role === "brand" ? "is refunded to you" : "goes back to the brand"}.`
    : outcome
      ? outcome.toCreator > 0
        ? `Inside 24 hours of the shoot: ${formatInr(outcome.toCreator)} goes to ${peer} for the late cancel, ${formatInr(outcome.refund)} is refunded to you.`
        : role === "brand"
          ? `${formatInr(outcome.refund)} is refunded to you in full.`
          : `The brand gets a full refund of ${formatInr(outcome.refund)}. Cancelling often lowers your ranking.`
      : "Checking refund…";

  return (
    <section className="cb cb-form">
      <strong>{started ? "Close this booking?" : b.status === "pending" ? "Cancel this request?" : "Cancel this booking?"}</strong>
      <p className="cb-note">{consequence}</p>
      <textarea
        rows={2}
        maxLength={300}
        placeholder={`Reason (${peer} will see this)`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {error ? <p className="booking-error">{error}</p> : null}
      <div className="cb-row">
        <button type="button" className="cb-ghost" disabled={busy} onClick={() => setOpen(false)}>
          Keep booking
        </button>
        <button
          type="button"
          className="cb-danger"
          disabled={busy || (!started && !outcome)}
          onClick={() =>
            void run(() => api.bookingAction(b.id, started ? "close-request" : "cancel", { reason }))
          }
        >
          {busy ? "Sending…" : started ? "Send request" : "Yes, cancel"}
        </button>
      </div>
    </section>
  );
}
