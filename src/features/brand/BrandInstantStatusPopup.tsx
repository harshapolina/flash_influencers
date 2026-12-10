import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { onBookingChanged } from "../../lib/bookingEvents";
import { Icon } from "../../lib/icons";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import { useSheetDrag } from "../../lib/useSheetDrag";
import { useAppStore } from "../../store/AppStore";
import { CloseBookingPanel } from "../bookings/CloseBookingPanel";
import { ShootPanel } from "../bookings/ShootPanel";
import { TripPanel } from "../bookings/TripPanel";
import "../bookings/bookings.css";
import type { Booking, Creator } from "../../types";

const CLOSED = ["rejected", "declined", "expired", "cancelled", "refunded", "filled"];

/**
 * Brand-side status popup for a booking: waiting → accepted (swap start codes, chat) →
 * shoot running → Shoot done (creator types the brand's end code) → content → complete.
 */

/** Matches MAX_CREATOR_COUNTERS on the server. */
const MAX_PRICE_ROUNDS = 2;
export function BrandInstantStatusPopup({
  bookingId: initialBookingId,
  creator: initialCreator,
  threadId: initialThreadId,
  onClose,
  onOpenChat,
}: {
  bookingId: string;
  creator: Creator;
  threadId?: string;
  onClose: () => void;
  onOpenChat: (threadId: string) => void;
}) {
  useOrbitOverlay();
  const drag = useSheetDrag<HTMLElement>(onClose);
  const { state } = useAppStore();
  const [bookingId, setBookingId] = useState(initialBookingId);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [groupWaiting, setGroupWaiting] = useState(0);
  const [threadId, setThreadId] = useState(initialThreadId || "");
  const [chatBusy, setChatBusy] = useState(false);
  const [counterBusy, setCounterBusy] = useState<"" | "accept" | "decline">("");
  const [counterError, setCounterError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const { booking: fresh } = await api.getBooking(bookingId);
      if (fresh.groupId && CLOSED.includes(fresh.status)) {
        // A request sent to several creators: follow whoever accepted, or keep waiting on the rest.
        const { bookings } = await api.listBookings();
        const group = bookings.filter((b) => b.groupId === fresh.groupId && b.id !== fresh.id);
        const winner =
          group.find((b) => b.id === fresh.filledBy) || group.find((b) => !CLOSED.includes(b.status) && b.status !== "pending");
        if (winner) {
          setBookingId(winner.id);
          setGroupWaiting(0);
          setBooking(winner);
          setThreadId(winner.threadId || "");
          return;
        }
        setGroupWaiting(group.filter((b) => b.status === "pending").length);
      } else {
        setGroupWaiting(fresh.groupId && fresh.status === "pending" ? Math.max(0, (fresh.groupSize || 1) - 1) : 0);
      }
      setBooking(fresh);
      if (fresh.threadId) setThreadId(fresh.threadId);
    } catch {
      /* keep the last known state */
    }
  }, [bookingId]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(id);
  }, [refresh]);
  useEffect(() => onBookingChanged(() => void refresh()), [refresh]);

  // Once the shoot is confirmed the popup steps aside: the booking carries on from the home screen's live card.
  const shotSeen = useRef<{ id: string; shot: boolean } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!booking) return;
    const shot = Boolean(booking.shotAt) && booking.status === "in_progress";
    const prev = shotSeen.current;
    shotSeen.current = { id: booking.id, shot };
    if (!prev || prev.id !== booking.id || prev.shot || !shot) return;
    const t = window.setTimeout(() => onCloseRef.current(), 1200);
    return () => window.clearTimeout(t);
    // Only re-run when the stage changes, so the 4–5s polls don't cancel the close.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.id, booking?.shotAt, booking?.status]);

  const creator =
    booking && booking.creatorId !== initialCreator.id
      ? state.creatorsCache.find((c) => c.id === booking.creatorId) || {
          ...initialCreator,
          name: booking.creatorName || "Creator",
        }
      : initialCreator;
  const rawStatus = booking?.status ?? "pending";
  // While others in a group request are still deciding, a decline from one isn't the end.
  const status = groupWaiting > 0 && CLOSED.includes(rawStatus) ? "pending" : rawStatus;
  const closed = CLOSED.includes(status);
  const accepted = !closed && status !== "pending";
  const done = status === "completed";
  const started = status === "in_progress";
  // After the brand confirms the shoot: the content stage (part 3 of the payment).
  const shootDone = started && !booking?.shotAt && Boolean(booking?.wrappedAt || booking?.handshake?.wrapAt);
  const delivered = status === "delivered";
  const wrapped = Boolean(booking?.shotAt) && (started || delivered);
  const firstName = creator.name.split(" ")[0];
  const m = booking?.money;

  const openChat = async () => {
    setChatBusy(true);
    try {
      const data = await api.openBookingChat(bookingId);
      const next = data.threadId || threadId;
      if (!next) return;
      onOpenChat(next);
      onClose();
    } catch {
      if (threadId) {
        onOpenChat(threadId);
        onClose();
      }
    } finally {
      setChatBusy(false);
    }
  };

  // The creator suggested a different price before accepting. Nothing is charged unless the brand agrees.
  const counter = status === "pending" ? booking?.offers?.find((o) => o.status === "open" && o.by === "creator") : undefined;
  const counterQuote = (() => {
    if (!counter || !booking) return null;
    const brandFee = Math.round(counter.amount * (booking.brandFeeRate ?? 0));
    const total = counter.amount + brandFee;
    const token = Math.round(total * 0.2);
    return { total, brandFee, topUp: token - (m?.held ?? 0), was: booking.creatorFee ?? m?.creatorFee ?? 0 };
  })();
  // The creator gets two price suggestions. Declining the first keeps the request open at the brand's
  // price; declining the last one ends the request with a full refund.
  const creatorPrices = (booking?.offers ?? []).filter((o) => o.by === "creator");
  const priceRound = creatorPrices.length;
  const finalRound = priceRound >= MAX_PRICE_ROUNDS;
  const declinedPrice = status === "pending" && !counter ? [...creatorPrices].reverse().find((o) => o.status === "declined") : undefined;
  const answerCounter = async (accept: boolean) => {
    if (!booking) return;
    setCounterBusy(accept ? "accept" : "decline");
    setCounterError("");
    try {
      const next = accept
        ? (await api.bookingAction(booking.id, "offer/accept")).booking
        : finalRound
          ? (await api.bookingAction(booking.id, "cancel", { reason: "Brand declined the creator's price" })).booking
          : (await api.bookingAction(booking.id, "offer/decline")).booking;
      setBooking(next);
    } catch (err) {
      setCounterError(err instanceof Error ? err.message : "Could not update the booking");
    } finally {
      setCounterBusy("");
    }
  };

  const cancelled = status === "cancelled";
  const closedByAgreement = booking?.closedReason === "Closed by agreement";
  const eyebrow = closed
    ? status === "expired"
      ? "NO RESPONSE"
      : cancelled
        ? "BOOKING CLOSED"
        : "REQUEST DECLINED"
    : done
      ? booking?.shotAt
        ? "BOOKING COMPLETE"
        : "SHOOT COMPLETE"
      : wrapped
        ? delivered
          ? "CONTENT TO REVIEW"
          : "SHOOT WRAPPED"
      : shootDone
        ? "SHOOT DONE"
      : started
        ? "SHOOT IN PROGRESS"
        : accepted
          ? "REQUEST ACCEPTED"
          : counter
            ? finalRound
              ? "FINAL PRICE TO REVIEW"
              : "NEW PRICE TO REVIEW"
            : declinedPrice
              ? "WAITING FOR REPLY"
              : "REQUEST SENT";
  const title = closed
    ? status === "expired"
      ? `${firstName} didn't respond in time.`
      : cancelled
        ? closedByAgreement
          ? `Booking with ${firstName} closed.`
          : booking?.cancel?.reason === "Brand declined the creator's price"
            ? `You declined ${firstName}'s price.`
            : booking?.cancel?.by === "creator"
            ? `${firstName} cancelled the booking.`
            : `You cancelled this booking.`
        : `${firstName} declined your request.`
    : done
      ? booking?.shotAt
        ? `Content approved. All paid.`
        : `Shoot with ${firstName} is complete.`
      : wrapped
        ? delivered
          ? `${firstName} sent the content.`
          : `Shoot with ${firstName} is wrapped.`
      : started
        ? shootDone
          ? `${firstName} finished the shoot.`
          : `Shooting with ${firstName}.`
        : accepted
          ? `${firstName} accepted your request.`
          : counter
            ? `${firstName} suggested ${priceRound > 1 ? "another" : "a different"} price.`
            : declinedPrice
              ? `You declined ${firstName}'s price.`
              : groupWaiting > 0 && rawStatus !== "pending"
            ? `Waiting on ${groupWaiting} more creator${groupWaiting === 1 ? "" : "s"}.`
            : groupWaiting > 0
              ? `Your request is with ${firstName} and ${groupWaiting} more.`
              : `Your request is with ${firstName}.`;
  const body = closed
    ? cancelled
      ? `${formatInr(m?.refunded ?? 0)} refunded to you${(m?.paidOut ?? 0) > 0 ? `, ${formatInr(m?.paidOut ?? 0)} paid to ${firstName} for the late cancel` : ""}.`
      : `Your ${formatInr(m?.refunded ?? 0)} token is refunded in full. Keep swiping for another creator.`
    : done
      ? booking?.shotAt
        ? `${formatInr(m?.paid ?? 0)} paid in three parts — token, shoot and content.`
        : `${formatInr(m?.balance ?? 0)} balance charged — ${formatInr(m?.paid ?? 0)} paid in total.`
      : wrapped
        ? delivered
          ? "Review it below. Approve to pay the last part, or ask for one round of changes."
          : `${firstName} sends the content next. You'll review it before the last part is paid.`
      : started
        ? shootDone
          ? booking?.contentPlan === "raw"
            ? `Read them the end code below — or approve now if you already have the footage.`
            : `Read them the end code below. The content comes next.`
          : `You're live with ${firstName}. Take your time to get it right.`
        : accepted
          ? booking?.confirm && !booking.confirm.paidAt
            ? booking.confirm.creatorAgreedAt
              ? `${firstName} agreed to the details. Pay the token below to confirm.`
              : `${firstName} accepted. Send the final details below — you pay once they agree.`
            : booking?.journey?.arrivedAt
            ? `${firstName} has arrived. Swap start codes to begin the shoot.`
            : booking?.journey?.startedAt
              ? `${firstName} is on the way. Follow them live below.`
              : `${firstName} can now see your location. You'll follow them live once they start the trip.`
          : declinedPrice
            ? `Your offer of ${formatInr(booking?.creatorFee ?? 0)} still stands. ${firstName} can accept it${priceRound < MAX_PRICE_ROUNDS ? " or suggest one more price" : ""}.`
            : groupWaiting > 0
            ? booking?.confirm
              ? "The first creator to accept gets the booking. Nothing is charged until you confirm the details."
              : "The first creator to accept gets the booking. Your one token is held safely until then."
            : booking?.confirm
              ? "We'll update this the moment they respond. Nothing is charged until you both confirm the details."
              : "We'll update this the moment they respond. Your token is held safely until then.";

  const step = (label: string, on: boolean, icon: "check" | "clock" | "camera" | "wallet" | "link") => (
    <div className={on ? "done" : "waiting"}>
      <span>
        <Icon name={on ? "check" : icon} size={10} />
      </span>
      <small>{label}</small>
    </div>
  );

  const sheet = (
    <div className="request-status-layer" role="dialog" aria-label="Booking status">
      <section ref={drag.ref} className={`request-status-popup ${accepted ? "accepted" : ""}${drag.expanded ? " rsp-full" : ""}`}>
        <button
          type="button"
          className="rsp-grabber"
          aria-label={drag.expanded ? "Shrink" : "Expand to full screen"}
          onClick={() => drag.setExpanded((v) => !v)}
        />
        <button className="request-popup-close" type="button" aria-label="Dismiss" onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
        <div className="request-popup-person">
          {creator.image ? (
            <img src={creator.image} alt={creator.name} />
          ) : (
            <b className="request-popup-initial">{creator.name.slice(0, 1).toUpperCase()}</b>
          )}
          <span>
            <Icon name={done ? "wallet" : accepted ? "check" : closed ? "close" : "clock"} size={18} />
          </span>
        </div>
        <small>{eyebrow}</small>
        <h2>{title}</h2>
        {counter && counterQuote ? (
          <div className="counter-offer-card">
            <div className="counter-rounds" aria-label={`Price round ${Math.min(priceRound, MAX_PRICE_ROUNDS)} of ${MAX_PRICE_ROUNDS}`}>
              <span aria-hidden>
                {Array.from({ length: MAX_PRICE_ROUNDS }, (_, i) => (
                  <i key={i} className={i < priceRound ? "used" : ""} />
                ))}
              </span>
              <small>
                Round {Math.min(priceRound, MAX_PRICE_ROUNDS)} of {MAX_PRICE_ROUNDS}
                {finalRound ? " · final price" : ""}
              </small>
            </div>
            <div className="counter-offer-row">
              <span>You offered</span>
              <s>{formatInr(counterQuote.was)}</s>
            </div>
            <div className="counter-offer-row strong">
              <span>{firstName} asks for</span>
              <b>{formatInr(counter.amount)}</b>
            </div>
            <div className="counter-offer-row">
              <span>New total with Orbitly fee</span>
              <span>{formatInr(counterQuote.total)}</span>
            </div>
            <p>
              {booking?.confirm
                ? "Nothing is charged until you confirm the details."
                : counterQuote.topUp > 0
                ? `Accepting adds ${formatInr(counterQuote.topUp)} to your token now; the rest is charged after the shoot.`
                : counterQuote.topUp < 0
                  ? `Accepting refunds ${formatInr(-counterQuote.topUp)} of your token straight away.`
                  : "Your token stays the same."}{" "}
              {finalRound
                ? `This is ${firstName}'s final price. Declining ends the request and refunds your token in full.`
                : `Declining keeps your offer; ${firstName} can accept it or suggest one more price.`}
            </p>
            {counterError ? <p className="booking-error">{counterError}</p> : null}
            <div className="counter-offer-actions">
              <button type="button" className="incoming-decline" disabled={!!counterBusy} onClick={() => void answerCounter(false)}>
                {counterBusy === "decline" ? (finalRound ? "Cancelling…" : "Declining…") : finalRound ? `Decline ${firstName}` : "Decline price"}
              </button>
              <button type="button" className="incoming-accept" disabled={!!counterBusy} onClick={() => void answerCounter(true)}>
                {counterBusy === "accept" ? "Accepting…" : `Accept ${formatInr(counter.amount)}`}
              </button>
            </div>
          </div>
        ) : (
          <p>{body}</p>
        )}

        {!closed && (
          <div className="request-progress four">
            {step(accepted ? "Accepted" : "Waiting", accepted, "clock")}
            <i className={started || delivered || done ? "done" : ""} />
            {step("Started", started || delivered || done, "camera")}
            <i className={wrapped || done ? "done" : ""} />
            {step("Content", wrapped || done, "link")}
            <i className={done ? "done" : ""} />
            {step("Paid", done, "wallet")}
          </div>
        )}

        {accepted && booking && (
          <div className="ibp-live">
            {status === "accepted" && <TripPanel booking={booking} role="brand" onBooking={setBooking} />}
            <ShootPanel bookingId={bookingId} booking={booking} role="brand" onBooking={setBooking} />
          </div>
        )}
        {booking && !closed && !done && groupWaiting === 0 && !counter && (
          <CloseBookingPanel booking={booking} role="brand" onBooking={setBooking} />
        )}

        <div className="ibp-shoot-actions">
          {!closed && !done && (
            <button type="button" className="request-chat-button" disabled={!accepted || chatBusy} onClick={() => void openChat()}>
              <Icon name={accepted ? "message" : "shield"} size={15} />
              {accepted ? (chatBusy ? "Opening chat…" : `Chat with ${firstName}`) : "Chat unlocks after acceptance"}
            </button>
          )}
          <button type="button" className="request-keep-swiping" onClick={onClose}>
            {status === "pending" ? "Keep swiping" : "Done"}
          </button>
        </div>
      </section>
    </div>
  );

  return createPortal(sheet, document.body);
}
