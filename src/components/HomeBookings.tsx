import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { Icon } from "../lib/icons";
import { useAppStore } from "../store/AppStore";
import { useChat } from "../features/chat/ChatProvider";
import { BookingTrackScreen } from "../features/brand/BookingTrackScreen";
import type { Booking } from "../types";
import { SectionTitle } from "./ui/SectionTitle";
import { googleMapsDirectionsUrl, openExternal } from "../lib/maps/googleMapsLinks";

const POLL_MS = 20_000;
const OTP_KEY = (id: string) => `orbitly.startOtp.${id}`;

type Role = "brand" | "creator";
type IssuedOtp = { code: string; expiresAt: string };

/* ---------------------------------------------------------------- time helpers */

/** Bookings store dates as "2026-12-03", "26 Nov 2026" or "Today"; times as "10:00 PM". */
function startOf(booking: Booking): Date | null {
  let day: Date | null = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(booking.date)) {
    const [y, m, d] = booking.date.split("-").map(Number);
    day = new Date(y, m - 1, d);
  } else if (/^today$/i.test(booking.date)) {
    day = new Date(booking.createdAt);
  } else if (!Number.isNaN(Date.parse(booking.date))) {
    day = new Date(booking.date);
  }
  if (!day || Number.isNaN(day.getTime())) return null;

  const match = booking.time?.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (match) {
    let hours = Number(match[1]) % 24;
    const meridiem = match[3]?.toLowerCase();
    if (meridiem === "pm" && hours < 12) hours += 12;
    if (meridiem === "am" && hours === 12) hours = 0;
    day.setHours(hours, Number(match[2] || 0), 0, 0);
    return day;
  }
  // Instant bookings without a time start as soon as they're booked.
  const isInstant = booking.bookingType === "instant" || booking.mode === "instant";
  return isInstant ? new Date(booking.createdAt) : day;
}

function hasClock(booking: Booking) {
  return Boolean(booking.time) || booking.bookingType === "instant" || booking.mode === "instant";
}

function dayLabel(date: Date) {
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

const clock = (date: Date) => date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

function span(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60 ? `${minutes % 60}m` : ""}`.trim();
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

function readOtp(id: string): IssuedOtp | null {
  try {
    const raw = window.sessionStorage.getItem(OTP_KEY(id));
    const parsed = raw ? (JSON.parse(raw) as IssuedOtp) : null;
    return parsed && Date.parse(parsed.expiresAt) > Date.now() ? parsed : null;
  } catch {
    return null;
  }
}

function saveOtp(id: string, otp: IssuedOtp) {
  try {
    window.sessionStorage.setItem(OTP_KEY(id), JSON.stringify(otp));
  } catch {
    /* storage blocked: the code stays visible until the screen closes */
  }
}

/* ------------------------------------------------------------------- component */

/**
 * Home-screen panel of booked (accepted) and live (in progress) bookings with their start
 * time, and the start-OTP step: the brand generates and shares the code, the creator
 * enters it on arrival to start the shoot.
 */
export function HomeBookings({ role, onSeeAll }: { role: Role; onSeeAll?: () => void }) {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [trackingId, setTrackingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (document.hidden) return;
    try {
      const data = await api.listBookings();
      setBookings(data.bookings || []);
    } catch {
      setBookings((current) => current ?? []);
    }
  }, []);

  useEffect(() => {
    void load();
    const poll = window.setInterval(() => void load(), POLL_MS);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const onVisible = () => !document.hidden && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const upcoming = useMemo(() => {
    const items = (bookings || []).filter((b) => b.status === "accepted" || b.status === "in_progress");
    return items.sort((a, b) => {
      if (a.status !== b.status) return a.status === "in_progress" ? -1 : 1;
      return (startOf(a)?.getTime() ?? 0) - (startOf(b)?.getTime() ?? 0);
    });
  }, [bookings]);

  if (!bookings || !upcoming.length) return null;

  const live = upcoming.filter((b) => b.status === "in_progress").length;
  const booked = upcoming.length - live;
  const summary = [live && `${live} live`, booked && `${booked} booked`].filter(Boolean).join(" · ");

  return (
    <section className="hb" aria-label="Your bookings">
      <SectionTitle title="Your bookings" action={onSeeAll ? "See all" : undefined} onClick={onSeeAll} />
      <p className="hb-summary">{summary}</p>
      <div className={`hb-list${upcoming.length > 1 ? " scroll" : ""}`}>
        {upcoming.map((booking) => (
          <BookingCard
            key={booking.id}
            booking={booking}
            role={role}
            now={now}
            onChanged={load}
            onTrack={() => setTrackingId(booking.id)}
          />
        ))}
      </div>
      {trackingId && <BookingTrackScreen bookingId={trackingId} onClose={() => setTrackingId(null)} />}
    </section>
  );
}

function BookingCard({
  booking,
  role,
  now,
  onChanged,
  onTrack,
}: {
  booking: Booking;
  role: Role;
  now: number;
  onChanged: () => Promise<void>;
  onTrack: () => void;
}) {
  const { issueBookingStartOtp, verifyBookingStart, updateBookingStatus } = useAppStore();
  const { openChat } = useChat();
  const [otp, setOtp] = useState<IssuedOtp | null>(() => readOtp(booking.id));
  const [entered, setEntered] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isLive = booking.status === "in_progress";
  const threadId = booking.threadId;
  const start = startOf(booking);
  const started = booking.startedAt ? new Date(booking.startedAt) : null;
  const counterpart = role === "brand" ? booking.creatorName || "Creator" : booking.brandName || "Brand";

  let timeMain = "Time to be confirmed";
  let timeNote = "";
  if (isLive && started) {
    timeMain = `Started ${clock(started)}`;
    timeNote = `${span(now - started.getTime())} in`;
  } else if (start) {
    timeMain = hasClock(booking) ? `${dayLabel(start)}, ${clock(start)}` : dayLabel(start);
    const until = start.getTime() - now;
    if (!hasClock(booking)) timeNote = "Time to be confirmed";
    else if (until > 60_000) timeNote = `Starts in ${span(until)}`;
    else if (until > -60 * 60_000) timeNote = "Starting now";
    else timeNote = `Due ${span(-until)} ago`;
  }
  const soon = !isLive && start != null && start.getTime() - now < 60 * 60_000;

  const otpLeft = otp ? Date.parse(otp.expiresAt) - now : 0;
  const otpValid = otp != null && otpLeft > 0;

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await task();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const generate = () =>
    run(async () => {
      const data = await issueBookingStartOtp(booking.id);
      const issued = { code: data.code, expiresAt: data.expiresAt };
      saveOtp(booking.id, issued);
      setOtp(issued);
    });

  const startShoot = () =>
    run(async () => {
      await verifyBookingStart(booking.id, entered.trim());
      setEntered("");
    });

  const complete = () => run(() => updateBookingStatus(booking.id, "completed"));

  // Directions to the brand's exact pinned location (falls back to the address text).
  const directions = async () => {
    const tab = window.open("about:blank", "_blank");
    let url = googleMapsDirectionsUrl(booking.location);
    try {
      const track = await api.trackBooking(booking.id);
      if (track.destination) url = googleMapsDirectionsUrl(track.destination);
    } catch {
      /* use the address text */
    }
    if (tab) tab.location.href = url;
    else openExternal(url);
  };

  return (
    <article className={`hb-card${isLive ? " live" : ""}${soon ? " soon" : ""}`}>
      <header className="hb-head">
        <span className={`hb-chip${isLive ? " live" : ""}`}>
          <i aria-hidden="true" />
          {isLive ? "Live now" : "Booked"}
        </span>
        <small>{booking.id}</small>
      </header>

      <h3>{booking.deliverable}</h3>
      <p className="hb-who">
        {role === "brand" ? "with" : "for"} <b>{counterpart}</b>
        {booking.location ? <> · {booking.location}</> : null}
      </p>

      <div className="hb-time">
        <span className="hb-time-icon" aria-hidden="true">
          <Icon name={isLive ? "camera" : "clock"} size={16} />
        </span>
        <span>
          <strong>{timeMain}</strong>
          {timeNote && <small>{timeNote}</small>}
        </span>
        <b className="hb-price">₹{booking.price.toLocaleString("en-IN")}</b>
      </div>

      {/* Start OTP step */}
      {!isLive && role === "brand" && (
        <div className="hb-otp">
          {otpValid && otp ? (
            <>
              <div className="hb-otp-label">
                <span>Start OTP</span>
                <small>Expires in {Math.floor(otpLeft / 60_000)}:{String(Math.floor((otpLeft % 60_000) / 1000)).padStart(2, "0")}</small>
              </div>
              <div className="hb-otp-code" aria-label={`Start OTP ${otp.code.split("").join(" ")}`}>
                {otp.code.split("").map((digit, index) => (
                  <span key={index}>{digit}</span>
                ))}
              </div>
              <p className="hb-otp-hint">Share this with {counterpart} when they arrive to start the shoot.</p>
            </>
          ) : (
            <div className="hb-otp-row">
              <p className="hb-otp-hint">
                {otp ? "The OTP expired. Generate a new one when the creator arrives." : "Generate a start OTP when the creator arrives."}
              </p>
              <button type="button" className="hb-btn primary" disabled={busy} onClick={() => void generate()}>
                <Icon name="shield" size={15} />
                {busy ? "Generating…" : otp ? "New OTP" : "Start OTP"}
              </button>
            </div>
          )}
        </div>
      )}

      {!isLive && role === "creator" && (
        <form
          className="hb-otp"
          onSubmit={(event) => {
            event.preventDefault();
            if (entered.trim().length >= 4) void startShoot();
          }}
        >
          <div className="hb-otp-label">
            <span>Start with OTP</span>
            <small>Ask {counterpart} for the code on arrival</small>
          </div>
          <div className="hb-otp-row">
            <input
              className="hb-otp-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="••••••"
              aria-label="Start OTP"
              value={entered}
              onChange={(event) => setEntered(event.target.value.replace(/\D/g, ""))}
            />
            <button type="submit" className="hb-btn primary" disabled={busy || entered.length < 4}>
              {busy ? "Starting…" : "Start shoot"}
            </button>
          </div>
        </form>
      )}

      {isLive && (
        <div className="hb-live">
          <span className="hb-live-dot" aria-hidden="true" />
          {role === "brand"
            ? `${counterpart} is shooting. Mark it complete once the deliverables are in.`
            : `Shoot in progress for ${counterpart}. The brand marks it complete.`}
        </div>
      )}

      {error && <p className="hb-error">{error}</p>}

      <footer className="hb-actions">
        {role === "brand" && (
          <button type="button" className="hb-btn" onClick={onTrack}>
            <Icon name="pin" size={15} />
            Track
          </button>
        )}
        {role === "creator" && !isLive && booking.location && (
          <button type="button" className="hb-btn" onClick={() => void directions()}>
            <Icon name="pin" size={15} />
            Directions
          </button>
        )}
        {threadId && (
          <button type="button" className="hb-btn" onClick={() => openChat({ threadId })}>
            <Icon name="message" size={15} />
            Chat
          </button>
        )}
        {role === "brand" && isLive && (
          <button type="button" className="hb-btn dark" disabled={busy} onClick={() => void complete()}>
            <Icon name="check" size={15} />
            {busy ? "Saving…" : "Mark complete"}
          </button>
        )}
      </footer>
    </article>
  );
}
