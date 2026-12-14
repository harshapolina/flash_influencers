import "./requestPopup.css";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useSheetDrag } from "../../lib/useSheetDrag";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { onBookingChanged, onOpenLiveBooking } from "../../lib/bookingEvents";
import { Icon } from "../../lib/icons";
import { toIstIsoDate } from "../../lib/istDate";
import { formatAccuracy, formatDistance, locatePrecisely, type GpsFix } from "../../lib/location";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import { useAppStore } from "../../store/AppStore";
import { BookingBrief } from "../bookings/BookingBrief";
import { CloseBookingPanel } from "../bookings/CloseBookingPanel";
import { ShootPanel, ShootSpot } from "../bookings/ShootPanel";
import { TripPanel } from "../bookings/TripPanel";
import "../bookings/bookings.css";
import type { Booking } from "../../types";

/**
 * How far the shoot spot is, by road, from where the creator is standing right now.
 * Uses a fresh high-accuracy GPS fix; the server answers with distance and time only, so the
 * exact spot stays hidden until they accept.
 */
type Distance = { roadKm: number | null; etaMin: number | null; straightKm: number; source: "gps" | "saved"; accuracyM: number | null };
const driveTime = (min: number) =>
  min < 60 ? `${min} min drive` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""} drive`;
function RequestDistance({ booking }: { booking: Booking }) {
  const remote = /^remote/i.test(booking.location || "");
  const [state, setState] = useState<{ d: Distance | null; loading: boolean; gpsOff: boolean }>({ d: null, loading: true, gpsOff: false });

  useEffect(() => {
    if (remote) return;
    let alive = true;
    const ask = (fix?: GpsFix, gpsOff = false) =>
      api
        .bookingDistance(booking.id, fix ? { lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy } : undefined)
        .then(({ distance }) => alive && setState({ d: distance, loading: false, gpsOff }))
        .catch(() => alive && setState({ d: null, loading: false, gpsOff }));
    const job = locatePrecisely(undefined, { targetM: 30, maxWaitMs: 8000 });
    job.promise.then((fix) => ask(fix)).catch(() => ask(undefined, true));
    return () => {
      alive = false;
      job.cancel();
    };
  }, [booking.id, remote]);

  if (remote)
    return (
      <div className="ibp-where">
        <span className="ibp-where-icon"><Icon name="briefcase" size={18} /></span>
        <p><strong>Remote shoot</strong><small>No travel · the brand ships the product</small></p>
      </div>
    );

  const { d, loading, gpsOff } = state;
  const km = d ? (d.roadKm ?? d.straightKm) : null;
  return (
    <div className="ibp-where" aria-live="polite">
      <span className="ibp-where-icon"><Icon name="pin" size={18} /></span>
      <p>
        {loading ? (
          <strong className="ibp-where-loading">Finding the distance…</strong>
        ) : km != null ? (
          <strong>
            {formatDistance(km)} away
            {d?.etaMin != null && <em> · {driveTime(d.etaMin)}</em>}
          </strong>
        ) : (
          <strong>{booking.location || "Area shared"}</strong>
        )}
        <small>
          {km != null
            ? `${d?.roadKm != null ? "By road" : "Straight line"} from ${d?.source === "gps" ? "you" : "your saved spot"}${
                d?.accuracyM ? ` (GPS ${formatAccuracy(d.accuracyM)})` : ""
              } · ${booking.location}`
            : gpsOff
              ? "Turn on location to see how far it is"
              : `${booking.location} · exact spot after you accept`}
        </small>
      </p>
      <span className="ibp-where-lock" title="Exact spot unlocks when you accept">
        <Icon name="lock" size={12} />
      </span>
    </div>
  );
}

const isInstant = (b: Booking) => b.bookingType === "instant" || b.mode === "instant";

/** A booking that should bring the popup up: a new request, or a shoot that is live today. */
function pickBooking(list: Booking[], dismissed: string[], today: string) {
  const open = list.filter((b) => !dismissed.includes(b.id));
  const pending = open.filter((b) => b.status === "pending");
  const request = pending.find(isInstant) || pending[0];
  if (request) return request;
  // Live shoots already sit on the home screen's ongoing card; only a fresh one (accepted in the
  // last few minutes, not yet seen) pops up by itself.
  return open.find(
    (b) =>
      (b.status === "in_progress" || b.status === "accepted") &&
      (isInstant(b) || b.date === today) &&
      !seenLive.has(b.id) &&
      Date.now() - Date.parse(b.startedAt || b.acceptedAt || b.createdAt) < 5 * 60_000,
  );
}

/** Live bookings the creator has already looked at this session. */
const seenLive = new Set<string>();
/** Requests the creator dismissed this session: kept outside the component so leaving Home
 *  (which remounts the popup) doesn't bring a dismissed request straight back. */
let dismissedThisSession: string[] = [];

/**
 * Creator-side booking popup.
 *  1. A brand books you → request with the payout, date and area (the exact spot stays hidden).
 *  2. You accept → the same popup shows the brand's location, the shoot codes and chat.
 *  3. You type the brand's start code → shoot runs; Shoot done → you type their end code → content → you're paid.
 */

/** Matches MAX_CREATOR_COUNTERS on the server. */
const MAX_PRICE_ROUNDS = 2;
export function InstantBookingPopup({
  onOpenWork,
  onOpenChat,
}: {
  onOpenWork?: () => void;
  onOpenChat?: (threadId: string) => void;
}) {
  const { updateBookingStatus, refreshBookings } = useAppStore();
  const [booking, setBooking] = useState<Booking | null>(null);
  useOrbitOverlay(Boolean(booking));
  const closeLatest = useRef<() => void>(() => {});
  const drag = useSheetDrag<HTMLElement>(() => closeLatest.current());
  const [busy, setBusy] = useState<"" | "accept" | "decline" | "chat" | "counter" | "withdraw">("");
  const [counterOpen, setCounterOpen] = useState(false);
  const [counterAmount, setCounterAmount] = useState("");
  const [error, setError] = useState("");
  const [dismissed, setDismissedState] = useState<string[]>(() => dismissedThisSession);
  const setDismissed = useCallback((next: (ids: string[]) => string[]) => {
    setDismissedState((ids) => {
      dismissedThisSession = next(ids);
      return dismissedThisSession;
    });
  }, []);
  const current = useRef<Booking | null>(null);
  current.current = booking;

  const load = useCallback(async () => {
    try {
      const { bookings } = await api.listBookings();
      const list = bookings || [];
      const open = current.current;
      // Stay on the booking we're showing until it closes or is dismissed.
      const same = open && list.find((b) => b.id === open.id);
      if (same && !["rejected", "declined", "expired", "cancelled", "refunded", "filled"].includes(same.status)) {
        setBooking(same);
        return;
      }
      setBooking(pickBooking(list, dismissed, toIstIsoDate()) || null);
    } catch {
      /* stay quiet when offline */
    }
  }, [dismissed]);

  // "Open" on the home screen's live booking card brings this booking back, even if it was dismissed.
  useEffect(
    () =>
      onOpenLiveBooking((id) => {
        setDismissed((ids) => ids.filter((x) => x !== id));
        api
          .getBooking(id)
          .then(({ booking: b }) => setBooking(b))
          .catch(() => {});
      }),
    [],
  );

  // A new request or update arrives over the live connection: show it now instead of at the next poll.
  useEffect(() => onBookingChanged(() => void load()), [load]);

  const live = booking && booking.status !== "pending";
  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), live ? 5000 : 8000);
    return () => window.clearInterval(id);
  }, [load, live]);

  // Once the brand confirms the shoot the popup steps aside: the booking carries on from the home screen's live card.
  const shotSeen = useRef<{ id: string; shot: boolean } | null>(null);
  useEffect(() => {
    if (!booking) return;
    const shot = Boolean(booking.shotAt) && booking.status === "in_progress";
    const prev = shotSeen.current;
    shotSeen.current = { id: booking.id, shot };
    if (!prev || prev.id !== booking.id || prev.shot || !shot) return;
    const id = booking.id;
    const t = window.setTimeout(() => {
      seenLive.add(id);
      setDismissed((ids) => [...ids, id]);
      setBooking((b) => (b?.id === id ? null : b));
    }, 1200);
    return () => window.clearTimeout(t);
    // Only re-run when the stage changes, so the 4–5s polls don't cancel the close.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.id, booking?.shotAt, booking?.status]);

  if (!booking) return null;

  const close = () => {
    setCounterOpen(false);
    setCounterAmount("");
    seenLive.add(booking.id);
    setDismissed((ids) => [...ids, booking.id]);
    setBooking(null);
    setError("");
  };
  closeLatest.current = close;

  const respond = async (status: "accepted" | "rejected") => {
    setBusy(status === "accepted" ? "accept" : "decline");
    setError("");
    try {
      const open = booking.offers?.find((o) => o.status === "open" && o.by === "brand");
      const next =
        status === "accepted" && open
          ? (await api.bookingAction(booking.id, "offer/accept")).booking
          : await updateBookingStatus(booking.id, status);
      await refreshBookings();
      if (status === "rejected") {
        close();
        return;
      }
      setBooking(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update booking");
    } finally {
      setBusy("");
    }
  };

  /** Propose a different fee before accepting. The brand is only charged a new price if they accept it. */
  const sendCounter = async (amount: number) => {
    setBusy("counter");
    setError("");
    try {
      const next = (await api.bookingAction(booking.id, "offer", { amount, note: "" })).booking;
      setBooking(next);
      setCounterOpen(false);
      setCounterAmount("");
      void refreshBookings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your price");
    } finally {
      setBusy("");
    }
  };

  const withdrawCounter = async () => {
    setBusy("withdraw");
    setError("");
    try {
      setBooking((await api.bookingAction(booking.id, "offer/withdraw")).booking);
      void refreshBookings();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not withdraw your price");
    } finally {
      setBusy("");
    }
  };

  const openChat = async () => {
    if (!onOpenChat) return;
    setBusy("chat");
    setError("");
    try {
      const data = await api.openBookingChat(booking.id);
      if (!data.threadId) {
        setError("Could not open chat");
        return;
      }
      onOpenChat(data.threadId);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat");
    } finally {
      setBusy("");
    }
  };

  const brand = booking.brandName || "A brand";
  const payout = booking.money?.payout ?? booking.creatorFee ?? booking.price;
  const pending = booking.status === "pending";
  const done = booking.status === "completed";
  const started = booking.status === "in_progress";
  // After the brand confirms the shoot: the content stage (part 3 of the payment).
  const shootDone = started && !booking.shotAt && Boolean(booking.wrappedAt || booking.handshake?.wrapAt);
  const delivered = booking.status === "delivered";
  const wrapped = Boolean(booking.shotAt) && (started || delivered);
  const offer = booking.offers?.find((o) => o.status === "open" && o.by === "brand");
  const myCounter = booking.offers?.find((o) => o.status === "open" && o.by === "creator");
  // Before accepting, the creator may suggest their own price twice; the brand can decline each one.
  const myPrices = (booking.offers ?? []).filter((o) => o.by === "creator");
  const roundsUsed = myPrices.length;
  const roundsLeft = Math.max(0, MAX_PRICE_ROUNDS - roundsUsed);
  const lastDeclined = !myCounter ? [...myPrices].reverse().find((o) => o.status === "declined") : undefined;
  // Prices are agreed on the creator's fee; the payout is that fee minus TheHype's commission.
  const fee = offer?.amount ?? booking.creatorFee ?? booking.money?.creatorFee ?? payout;
  const commissionRate =
    booking.commissionRate ?? (booking.money?.creatorFee ? (booking.money.commission ?? 0) / booking.money.creatorFee : 0);
  const payoutFor = (amount: number) => Math.round(amount - Math.round(amount * commissionRate));
  const listPrice = booking.listPrice ?? booking.creatorFee ?? fee;
  const minFee = booking.minPrice ? Math.min(booking.minPrice, listPrice) : Math.ceil(listPrice * 0.5);
  const maxFee = Math.floor(listPrice * 3);
  const typed = Math.round(Number(counterAmount.replace(/[^0-9]/g, "")) || 0);
  const counterValid = typed >= minFee && typed <= maxFee && typed !== fee;
  const suggestions = [1.1, 1.2, 1.3].map((r) => Math.round((fee * r) / 100) * 100).filter((v) => v <= maxFee);

  const progress = (
    <div className="request-progress four">
      {[
        { label: "Accepted", on: true },
        { label: "Started", on: started || delivered || done },
        { label: "Content", on: wrapped || done },
        { label: "Paid", on: done },
      ].map((step, i) => (
        <Fragment key={step.label}>
          {i > 0 && <i className={step.on ? "done" : ""} />}
          <div className={step.on ? "done" : "waiting"}>
            <span>
              <Icon name={step.on ? "check" : i === 1 ? "camera" : "wallet"} size={10} />
            </span>
            <small>{step.label}</small>
          </div>
        </Fragment>
      ))}
    </div>
  );

  return createPortal(
    <div className="request-status-layer" role="dialog" aria-label={pending ? "Booking request" : "Shoot day"}>
      <section
        ref={drag.ref}
        className={`request-status-popup instant-booking-popup${pending ? "" : " accepted"}${drag.expanded ? " rsp-full" : ""}`}
      >
        <button
          type="button"
          className="rsp-grabber"
          aria-label={drag.expanded ? "Shrink" : "Expand to full screen"}
          onClick={() => drag.setExpanded((v) => !v)}
        />
        <button className="request-popup-close" type="button" aria-label="Dismiss" onClick={close}>
          <Icon name="close" size={16} />
        </button>

        {pending ? (
          <>
            <div className="ibp-hero">
              <span className={`ibp-pill${isInstant(booking) ? " is-instant" : ""}`}>
                <i aria-hidden /> {isInstant(booking) ? "Instant request" : "New request"}
              </span>
              <h2 className="ibp-title">
                {brand} wants you{isInstant(booking) ? " now" : ""}
              </h2>
              <p className="ibp-amount">{formatInr(myCounter ? payoutFor(myCounter.amount) : payout)}</p>
              <span className="ibp-amount-label">
                {myCounter ? "Your price · your payout if they agree" : offer ? "Their offer · your payout" : "You get paid"}
              </span>
            </div>
            {roundsUsed > 0 || counterOpen ? (
              <div className="ibp-rounds" aria-label={`Price suggestions: ${Math.min(roundsUsed + (counterOpen && !myCounter ? 1 : 0), MAX_PRICE_ROUNDS)} of ${MAX_PRICE_ROUNDS}`}>
                <span className="ibp-rounds-dots" aria-hidden>
                  {Array.from({ length: MAX_PRICE_ROUNDS }, (_, i) => (
                    <i key={i} className={i < roundsUsed ? "used" : counterOpen && !myCounter && i === roundsUsed ? "now" : ""} />
                  ))}
                </span>
                <small>
                  {counterOpen && !myCounter
                    ? `Price suggestion ${roundsUsed + 1} of ${MAX_PRICE_ROUNDS}`
                    : roundsLeft
                      ? `${roundsUsed} of ${MAX_PRICE_ROUNDS} price suggestions used`
                      : "Both price suggestions used"}
                </small>
              </div>
            ) : null}
            {lastDeclined && !counterOpen ? (
              <p className="ibp-counter-note declined">
                {brand} declined {formatInr(lastDeclined.amount)}.{" "}
                {roundsLeft
                  ? `Accept their ${formatInr(fee)}, or suggest one more price.`
                  : `This is their final price: accept ${formatInr(fee)} or decline the request.`}
              </p>
            ) : null}
            {myCounter ? (
              <p className="ibp-counter-note">
                You asked for {formatInr(myCounter.amount)} instead of {formatInr(booking.creatorFee ?? listPrice)}. Waiting for {brand} to accept.
                Nothing changes for them unless they agree.
              </p>
            ) : null}
            <RequestDistance booking={booking} />
            <BookingBrief booking={booking} chips />
            {error ? <p className="booking-error ibp-error">{error}</p> : null}
            {counterOpen && !myCounter ? (
              <form
                className="ibp-counter"
                ref={(el) => {
                  // On small phones the form opens below the fold: bring it into view.
                  if (el && !el.dataset.shown) {
                    el.dataset.shown = "1";
                    window.setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
                  }
                }}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (counterValid && !busy) void sendCounter(typed);
                }}
              >
                <label htmlFor="ibp-counter-input">Your price for this booking</label>
                <div className="ibp-counter-input">
                  <span aria-hidden>₹</span>
                  <input
                    id="ibp-counter-input"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={String(fee)}
                    value={counterAmount}
                    onChange={(e) => setCounterAmount(e.target.value.replace(/[^0-9]/g, "").slice(0, 7))}
                  />
                </div>
                <div className="ibp-counter-chips">
                  {suggestions.map((v) => (
                    <button key={v} type="button" className={typed === v ? "on" : ""} onClick={() => setCounterAmount(String(v))}>
                      {formatInr(v)}
                    </button>
                  ))}
                </div>
                <small className="ibp-counter-hint">
                  {typed && !counterValid
                    ? typed === fee
                      ? "That's the price already offered. Accept the request instead."
                      : `Choose between ${formatInr(minFee)} and ${formatInr(maxFee)}.`
                    : typed
                      ? `You get ${formatInr(payoutFor(typed))} after the ${Math.round(commissionRate * 100)}% fee`
                      : `${brand} offered ${formatInr(fee)}${roundsLeft === 1 ? " · last suggestion" : ""}`}
                </small>
                <div className="ibp-actions">
                  <button type="button" className="incoming-decline" disabled={!!busy} onClick={() => setCounterOpen(false)}>
                    Back
                  </button>
                  <button type="submit" className="incoming-accept" disabled={!counterValid || !!busy}>
                    {busy === "counter" ? "Sending…" : "Send price"}
                  </button>
                </div>
              </form>
            ) : myCounter ? (
              <div className="ibp-actions">
                <button
                  type="button"
                  className="incoming-decline"
                  disabled={!!busy}
                  onClick={() => void respond("rejected")}
                >
                  {busy === "decline" ? "Declining…" : "Decline"}
                </button>
                <button type="button" className="incoming-decline" disabled={!!busy} onClick={() => void withdrawCounter()}>
                  {busy === "withdraw" ? "Withdrawing…" : "Withdraw price"}
                </button>
              </div>
            ) : (
              <>
                <div className="ibp-actions">
                  <button
                    type="button"
                    className="incoming-decline"
                    disabled={!!busy}
                    onClick={() => void respond("rejected")}
                  >
                    {busy === "decline" ? "Declining…" : "Decline"}
                  </button>
                  <button
                    type="button"
                    className="incoming-accept"
                    disabled={!!busy}
                    onClick={() => void respond("accepted")}
                  >
                    {busy === "accept" ? "Accepting…" : `Accept ${formatInr(payout)}`}
                  </button>
                </div>
                {roundsLeft > 0 ? (
                  <button type="button" className="ibp-counter-open" disabled={!!busy} onClick={() => setCounterOpen(true)}>
                    <Icon name="wallet" size={14} /> {roundsUsed ? "Suggest another price" : "Suggest a different price"}
                  </button>
                ) : null}
              </>
            )}
            <p className="ibp-trust">
              <Icon name="shield" size={12} />
              <span>{booking.confirm ? "Nothing is paid until you both confirm" : "Token secured by TheHype"}</span>
            </p>
          </>
        ) : (
          <>
            <div className="ibp-icon ibp-icon-success" aria-hidden>
              <Icon name={done ? "wallet" : "check"} size={22} />
            </div>
            <small className="ibp-eyebrow">
              {done
                ? booking.shotAt
                  ? "Booking complete"
                  : "Shoot complete"
                : wrapped
                  ? delivered
                    ? "Content sent"
                    : "Shoot wrapped"
                  : started
                    ? shootDone
                      ? "Shoot done"
                      : "Shoot in progress"
                    : "Request accepted"}
            </small>
            <h2 className="ibp-title">
              {done
                ? `You've been paid for ${brand}.`
                : wrapped
                  ? delivered
                    ? `Waiting for ${brand} to approve.`
                    : booking.contentDueAt
                      ? `Content due ${new Date(booking.contentDueAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "numeric", minute: "2-digit" })}.`
                      : "Now deliver the content."
                : started
                  ? shootDone
                    ? `Ask ${brand} for the end code.`
                    : `Shooting with ${brand}.`
                  : booking.confirm && !booking.confirm.paidAt
                    ? `Confirm the details with ${brand}.`
                    : `You're booked with ${brand}.`}
            </h2>
            <p className="ibp-accepted-copy">
              {done
                ? booking.shotAt
                  ? "The brand approved the content — your full payment is released."
                  : "The shoot is done and the brand's payment went through."
                : wrapped
                  ? delivered
                    ? "The rest of your payment releases when they approve — or automatically in 72h."
                    : `${formatInr(booking.money?.tokenRelease ?? 0)} released to you. Send the content to get the rest.`
                : started
                  ? shootDone
                    ? `Type it below — ${formatInr(booking.money?.tokenRelease ?? 0)} is released to you as soon as it matches.`
                    : "You're live. Take your time to get the shots right."
                  : booking.confirm && !booking.confirm.paidAt
                    ? `Price agreed at ${formatInr(booking.creatorFee ?? payout)}. Check ${brand}'s final details below.`
                    : `Price agreed at ${formatInr(booking.creatorFee ?? payout)}. Head to the brand's location; questions go in chat.`}
            </p>
            {progress}
            {!done && (
              <details className="bbrief-more">
                <summary>
                  <Icon name="sparkles" size={13} /> What {brand} needs
                  <Icon name="chevron" size={13} />
                </summary>
                <BookingBrief booking={booking} compact />
              </details>
            )}

            <div className="ibp-live">
            {booking.status === "accepted" && <ShootSpot booking={booking} role="creator" />}
            {booking.status === "accepted" && <TripPanel booking={booking} role="creator" onBooking={setBooking} />}
            <ShootPanel bookingId={booking.id} booking={booking} role="creator" onBooking={setBooking} />
            </div>
            {!done && (
              <CloseBookingPanel
                booking={booking}
                role="creator"
                onBooking={(next) => {
                  if (next.status === "cancelled") {
                    void refreshBookings();
                    close();
                    return;
                  }
                  setBooking(next);
                }}
              />
            )}

            <div className="ibp-shoot-actions">
              {!done && (
                <button
                  type="button"
                  className="request-chat-button"
                  disabled={!onOpenChat || !!busy}
                  onClick={() => void openChat()}
                >
                  <Icon name="message" size={15} />
                  {busy === "chat" ? "Opening chat…" : `Chat with ${brand}`}
                </button>
              )}
              {error ? <p className="booking-error ibp-error">{error}</p> : null}
            </div>
          </>
        )}

        <button
          type="button"
          className="request-keep-swiping ibp-secondary"
          onClick={() => {
            close();
            if (done) onOpenWork?.();
          }}
        >
          {pending ? "Dismiss" : done ? "Done" : "Close"}
        </button>
      </section>
    </div>,
    document.body,
  );
}
