import { useCallback, useEffect, useState } from "react";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { openBookingChat, openLiveBooking } from "../../lib/bookingEvents";
import { Icon } from "../../lib/icons";
import type { Booking, BookingStatus, Creator } from "../../types";
import "./liveCard.css";

type Role = "brand" | "creator";

const ONGOING: BookingStatus[] = ["in_progress", "accepted", "delivered", "disputed", "pending"];
const STEPS = ["Requested", "Booked", "Shooting", "Paid"];

const stepOf = (s: BookingStatus) => (s === "pending" ? 0 : s === "accepted" ? 1 : s === "completed" ? 3 : 2);

const fmtDistance = (m?: number) => (m == null ? "" : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`);

/** Pending group requests show once (one card per group), live bookings first, newest first. */
export function ongoing(list: Booking[]) {
  const seen = new Set<string>();
  return list
    .filter((b) => ONGOING.includes(b.status))
    .sort(
      (a, b) =>
        ONGOING.indexOf(a.status) - ONGOING.indexOf(b.status) || Date.parse(b.createdAt) - Date.parse(a.createdAt),
    )
    .filter((b) => {
      if (!b.groupId || b.status !== "pending") return true;
      if (seen.has(b.groupId)) return false;
      seen.add(b.groupId);
      return true;
    })
    .slice(0, 4);
}

/** What happens next, in one line, for whoever is looking. */
export function nextStep(b: Booking, role: Role) {
  const peer = role === "brand" ? (b.creatorName || "The creator").split(" ")[0] : b.brandName || "The brand";
  const j = b.journey;
  if (b.closeRequest)
    return b.closeRequest.by === role
      ? { icon: "clock" as const, text: `You asked to close · waiting for ${peer}`, tone: "" }
      : { icon: "close" as const, text: `${peer} wants to close this booking · open to respond`, tone: "warn" };
  switch (b.status) {
    case "pending": {
      const counter = b.offers?.find((o) => o.status === "open");
      if (counter && counter.by !== role)
        return { icon: "wallet" as const, text: `${peer} asked for ${formatInr(counter.amount)} · open to accept or decline`, tone: "warn" };
      if (counter)
        return { icon: "clock" as const, text: `You asked for ${formatInr(counter.amount)} · waiting for ${peer}`, tone: "" };
      const declined = [...(b.offers ?? [])].reverse().find((o) => o.by === "creator" && o.status === "declined");
      if (declined && role === "creator")
        return { icon: "wallet" as const, text: `${peer} declined ${formatInr(declined.amount)} · open to reply`, tone: "warn" };
      if (declined)
        return { icon: "clock" as const, text: `You declined ${formatInr(declined.amount)} · waiting for ${peer}`, tone: "" };
      return role === "creator"
        ? { icon: "bell" as const, text: "New request · accept to unlock the exact location", tone: "warn" }
        : { icon: "clock" as const, text: `Waiting for ${peer} to accept`, tone: "" };
    }
    case "accepted":
      if (b.confirm && !b.confirm.paidAt) {
        const c = b.confirm;
        if (role === "brand")
          return c.creatorAgreedAt
            ? { icon: "wallet" as const, text: `${peer} agreed · pay the token to confirm`, tone: "warn" }
            : c.changesNote
              ? { icon: "message" as const, text: `${peer} asked for changes · open to update`, tone: "warn" }
              : c.sentAt
                ? { icon: "clock" as const, text: `Details sent · waiting for ${peer} to agree`, tone: "" }
                : { icon: "check" as const, text: `${peer} accepted · send the final details`, tone: "warn" };
        return c.creatorAgreedAt
          ? { icon: "clock" as const, text: `You agreed · waiting for ${peer} to pay`, tone: "" }
          : c.sentAt && !c.changesNote
            ? { icon: "check" as const, text: `${peer} sent the final details · open to agree`, tone: "warn" }
            : { icon: "clock" as const, text: `Waiting for ${peer}'s final details`, tone: "" };
      }
      if (j?.arrivedAt)
        return { icon: "check" as const, text: role === "brand" ? `${peer} has arrived · read them your start code` : `You've arrived · type ${peer}'s start code`, tone: "go" };
      if (j?.startedAt)
        return {
          icon: "pin" as const,
          text: `${role === "brand" ? `${peer} is on the way` : "On the way"}${j.distanceM != null ? ` · ${fmtDistance(j.distanceM)}` : ""}${j.etaMin != null ? ` · ${j.etaMin <= 0 ? "arriving" : `${j.etaMin} min`}` : ""}`,
          tone: "go",
        };
      return role === "creator"
        ? { icon: "pin" as const, text: `Start your trip, then type ${peer}'s start code there`, tone: "" }
        : { icon: "check" as const, text: `${peer} accepted · read them your start code when you meet`, tone: "" };
    case "in_progress":
      if (b.shotAt) {
        const due = dueText(b.contentDueAt);
        if (due.late)
          return role === "creator"
            ? { icon: "clock" as const, text: `Content is late by ${due.span} · send it now`, tone: "warn" }
            : { icon: "clock" as const, text: `Content late by ${due.span} · give more time or report`, tone: "warn" };
        return role === "creator"
          ? { icon: "camera" as const, text: `${b.revisionNote ? "Send the changes" : "Content due"} ${due.when}${due.span ? ` · in ${due.span}` : ""}`, tone: "warn" }
          : { icon: "clock" as const, text: `${b.revisionNote ? "Changes due" : "Content due"} ${due.when}${due.span ? ` · in ${due.span}` : ""}`, tone: "" };
      }
      if (b.wrappedAt || b.handshake?.wrapAt)
        return role === "brand"
          ? { icon: "check" as const, text: `${peer} finished the shoot · read them your end code`, tone: "warn" }
          : { icon: "clock" as const, text: `Shoot done · type ${peer}'s end code`, tone: "warn" };
      return { icon: "camera" as const, text: role === "creator" ? "Shoot running · tap Shoot done when you wrap up" : `Shoot running · ${peer} taps Shoot done when finished`, tone: "go" };
    case "delivered":
      return role === "brand"
        ? { icon: "camera" as const, text: "Content delivered · review and approve", tone: "warn" }
        : { icon: "clock" as const, text: `Delivered · waiting for ${peer} to approve`, tone: "" };
    default:
      return { icon: "shield" as const, text: "Under review by Orbitly", tone: "warn" };
  }
}

/** "Mon, 6:00 pm" + "1d 2h" until (or since) the content is due. */
function dueText(iso?: string) {
  if (!iso) return { when: "soon", span: "", late: false };
  const ms = Date.parse(iso) - Date.now();
  const m = Math.max(1, Math.round(Math.abs(ms) / 60000));
  const h = Math.floor(m / 60);
  const span = m < 60 ? `${m} min` : h < 24 ? `${h}h${m % 60 ? ` ${m % 60}m` : ""}` : `${Math.floor(h / 24)}d${h % 24 ? ` ${h % 24}h` : ""}`;
  const when = new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "numeric", minute: "2-digit" });
  return { when, span, late: ms < 0 };
}

export const STATUS_PILL: Partial<Record<BookingStatus, string>> = {
  pending: "Requested",
  accepted: "Booked",
  in_progress: "Shooting",
  delivered: "Delivered",
  disputed: "In review",
};

/**
 * Ongoing bookings at the top of the home screen: who it's with, where it stands, the one next step,
 * and quick Open / Chat. Polls so both phones stay in step.
 */
export function LiveBookingCard({ role, creators = [] }: { role: Role; creators?: Creator[] }) {
  const [items, setItems] = useState<Booking[]>([]);
  const [chatBusy, setChatBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const { bookings } = await api.listBookings();
      setItems(ongoing(bookings || []));
    } catch {
      /* keep the last list when offline */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 6000);
    return () => window.clearInterval(t);
  }, [load]);

  if (!items.length) return null;

  const chat = async (b: Booking) => {
    setChatBusy(b.id);
    try {
      const { threadId } = await api.openBookingChat(b.id);
      if (threadId) openBookingChat({ threadId, bookingId: b.id, creatorId: b.creatorId });
    } catch {
      if (b.threadId) openBookingChat({ threadId: b.threadId, bookingId: b.id, creatorId: b.creatorId });
    } finally {
      setChatBusy("");
    }
  };

  return (
    <section className="live-wrap" aria-label="Ongoing bookings">
      <div className="live-title">
        <span>
          <i /> {items.length === 1 ? "Ongoing booking" : `${items.length} ongoing bookings`}
        </span>
      </div>
      <div className={`live-track ${items.length > 1 ? "multi" : ""}`}>
        {items.map((b) => {
          const peerName = role === "brand" ? b.creatorName || "Creator" : b.brandName || "Brand";
          const image = role === "brand" ? creators.find((c) => c.id === b.creatorId)?.image : undefined;
          const amount = role === "creator" ? b.money?.payout ?? b.creatorFee ?? b.price : b.creatorFee ?? b.price;
          const step = stepOf(b.status);
          const next = nextStep(b, role);
          const canChat = b.status !== "pending";
          return (
            <article key={b.id} className={`live-card s-${b.status}`}>
              <header className="live-card-head">
                <span className="live-avatar">
                  {image ? <img src={image} alt="" /> : peerName.slice(0, 1).toUpperCase()}
                </span>
                <p>
                  <strong>{peerName}</strong>
                  <small>
                    {b.deliverable}
                    {b.time ? ` · ${b.time}` : b.bookingType === "instant" ? " · Today" : b.date ? ` · ${b.date}` : ""}
                  </small>
                </p>
                <span className="live-amount">
                  <b>{formatInr(amount)}</b>
                  <em className={`live-pill p-${b.status}`}>{b.status === "in_progress" && b.shotAt ? "Content" : b.status === "accepted" && b.confirm && !b.confirm.paidAt ? "Confirming" : STATUS_PILL[b.status] || b.status}</em>
                </span>
              </header>

              <ol className="live-steps" aria-label={`Stage: ${STEPS[step]}`}>
                {STEPS.map((label, i) => (
                  <li key={label} className={i < step ? "done" : i === step ? "now" : ""}>
                    <i />
                    <span>{label}</span>
                  </li>
                ))}
              </ol>

              <p className={`live-next ${next.tone}`}>
                <Icon name={next.icon} size={13} />
                <span>{next.text}</span>
              </p>

              <div className="live-actions">
                <button type="button" className="live-open" onClick={() => openLiveBooking(b.id)}>
                  {b.closeRequest && b.closeRequest.by !== role
                    ? "Respond"
                    : b.status === "pending" && role === "creator"
                    ? "Review request"
                    : b.status === "in_progress" && b.shotAt && role === "creator"
                      ? "Send content"
                      : b.status === "delivered" && role === "brand"
                        ? "Review content"
                        : b.status === "accepted" && b.confirm && !b.confirm.paidAt
                          ? role === "brand"
                            ? b.confirm.creatorAgreedAt ? "Pay to confirm" : "Confirm details"
                            : b.confirm.version > 0 && !b.confirm.creatorAgreedAt ? "Review details" : "Open booking"
                        : b.status === "accepted"
                          ? role === "brand" ? "Show start code" : "Enter start code"
                          : b.status === "in_progress" && !b.shotAt
                            ? "Open shoot"
                            : "Open booking"}
                  <Icon name="arrow" size={13} />
                </button>
                <button
                  type="button"
                  className="live-chat"
                  disabled={!canChat || chatBusy === b.id}
                  onClick={() => void chat(b)}
                  aria-label={canChat ? `Chat with ${peerName}` : "Chat opens after acceptance"}
                >
                  <Icon name="message" size={16} />
                  <span>{chatBusy === b.id ? "…" : "Chat"}</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
