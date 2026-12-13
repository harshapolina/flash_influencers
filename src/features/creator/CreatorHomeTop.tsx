import { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { onBookingChanged, openLiveBooking } from "../../lib/bookingEvents";
import { haptic } from "../../lib/haptics";
import { Icon } from "../../lib/icons";
import { toIstIsoDate } from "../../lib/istDate";
import type { Booking } from "../../types";
import { ongoing, STATUS_PILL } from "../bookings/LiveBookingCard";
import { ClayLavMic, ClayScriptPad, ClayTripodCamera, CountUp, MiniBars, Sparkle, useNow } from "./creatorArt";
import "./creatorHome.css";
import "./creatorTheme.css";
import "./creatorPaletteAuto.css";
import "./creatorPalette.css";

const DAY = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Calendar day (IST) a booking happens on, as YYYY-MM-DD. "Today" / instant → the day it was made. */
export function bookingDay(b: Booking): string {
  const raw = (b.date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const made = toIstIsoDate(new Date(b.createdAt || Date.now()));
  if (!raw || /today/i.test(raw) || b.bookingType === "instant") return made;
  if (/tomorrow/i.test(raw)) return toIstIsoDate(new Date(Date.parse(b.createdAt || "") + DAY));
  const m = /^(\d{1,2})\s+([A-Za-z]{3})/.exec(raw);
  if (m) {
    const month = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
    if (month >= 0) {
      const year = Number(made.slice(0, 4));
      return `${year}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    }
  }
  return made;
}

/** Seven days centred on today (3 before, today, 3 after), in IST. */
export function currentWeek() {
  const todayIso = toIstIsoDate();
  const [y, mo, d] = todayIso.split("-").map(Number);
  const today = new Date(Date.UTC(y, mo - 1, d));
  const start = today.getTime() - 3 * DAY;
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start + i * DAY);
    return {
      iso: date.toISOString().slice(0, 10),
      weekday: WEEKDAYS[date.getUTCDay()],
      day: date.getUTCDate(),
      month: MONTHS[date.getUTCMonth()],
    };
  });
}

export const prettyDay = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
};

type Props = {
  name: string;
  avatar: string;
  location: string;
  hasAlerts: boolean;
  available: number;
  month: number;
  greeting: string;
  instantOn: boolean;
  instantBusy: boolean;
  instantError: string;
  socialsConnected: number;
  onProfile?: () => void;
  onLocation: () => void;
  onNotifications?: () => void;
  onToggleInstant: () => void;
  onAvailability?: () => void;
  onSocials?: () => void;
  onWork?: () => void;
  onEarnings?: () => void;
};

export function CreatorHomeTop(props: Props) {
  const {
    name,
    avatar,
    location,
    hasAlerts,
    available,
    month,
    greeting,
    instantOn,
    instantBusy,
    instantError,
    socialsConnected,
  } = props;
  const [bookings, setBookings] = useState<Booking[]>([]);
  const week = useMemo(currentWeek, []);
  const todayIso = toIstIsoDate();
  const [selected, setSelected] = useState(todayIso);

  const load = useCallback(async () => {
    try {
      const { bookings: list } = await api.listBookings();
      setBookings(ongoing(list || []));
    } catch {
      /* keep the last list when offline */
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 6000);
    const off = onBookingChanged(() => void load());
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [load]);

  // A live booking from an earlier day is still on today's plate.
  const dayOf = useCallback((b: Booking) => {
    const day = bookingDay(b);
    return day < todayIso ? todayIso : day;
  }, [todayIso]);
  const busyDays = useMemo(() => new Set(bookings.map(dayOf)), [bookings, dayOf]);
  // Plan: what's on the chosen day and after it, soonest first.
  const plan = useMemo(
    () =>
      bookings
        .map((b) => ({ b, day: dayOf(b) }))
        .filter((x) => x.day >= selected)
        .sort((a, b) => a.day.localeCompare(b.day)),
    [bookings, selected, dayOf],
  );
  const first = plan[0];
  const second = plan[1];
  const brands = [...new Set(bookings.map((b) => b.brandName || "Brand"))];
  const firstName = name.split(" ")[0] || name;
  const now = useNow();
  // Bookings on each day of this week (the same days the week strip dots).
  const weekCounts = useMemo(
    () => week.map((d) => bookings.filter((b) => dayOf(b) === d.iso).length),
    [bookings, week, dayOf],
  );
  const todayIndex = week.findIndex((d) => d.iso === todayIso);
  const next = useMemo(() => {
    const live = bookings.find((b) => b.status === "in_progress");
    if (live) return { b: live, day: todayIso };
    const booked = bookings
      .filter((b) => b.status === "accepted")
      .map((b) => ({ b, day: dayOf(b) }))
      .sort((a, b) => a.day.localeCompare(b.day))[0];
    if (booked) return booked;
    const waiting = bookings.find((b) => b.status === "pending");
    return waiting ? { b: waiting, day: dayOf(waiting) } : null;
  }, [bookings, dayOf, todayIso]);
  const waitingCount = bookings.filter((b) => b.status === "pending").length;
  const nextLabel = (() => {
    if (!next) return { kicker: "Next shoot", title: "Nothing yet", sub: "Open days to get booked" };
    const brand = next.b.brandName || "Brand";
    if (next.b.status === "in_progress") return { kicker: "Live now", title: "Shooting", sub: `with ${brand}` };
    if (next.b.status === "pending") {
      const mins = Math.max(0, Math.round((now - Date.parse(next.b.createdAt || "")) / 60_000));
      return {
        kicker: `${waitingCount} waiting`,
        title: "Reply fast",
        sub: Number.isFinite(mins) ? `${brand} · ${mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h`} ago` : brand,
      };
    }
    const days = Math.round((Date.parse(next.day) - Date.parse(todayIso)) / DAY);
    return {
      kicker: "Next shoot",
      title: days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`,
      sub: `${brand}${next.b.time ? ` · ${next.b.time}` : ""}`,
    };
  })();
  const city = location.split(",")[0];

  return (
    <div className="ch3">
      <header className="ch3-head">
        <button className="ch3-avatar" type="button" onClick={props.onProfile} aria-label="Open profile">
          {avatar ? <img src={avatar} alt="" /> : firstName.slice(0, 1).toUpperCase()}
        </button>
        <button className="ch3-hello" type="button" onClick={props.onLocation} aria-label="Set exact location">
          <strong>Hello, {firstName}</strong>
          <small>
            Today {prettyDay(todayIso)} · {city}
          </small>
        </button>
        <button className="ch3-round" type="button" onClick={props.onNotifications} aria-label="Open notifications">
          <Icon name="bell" size={21} />
          {hasAlerts && <i />}
        </button>
      </header>

      <section className={`ch3-hero${instantOn ? " is-live" : ""}`}>
        <div className="ch3-hero-copy">
          <span className={`ch3-live${instantOn ? " on" : ""}`}>
            <i aria-hidden="true" />
            {instantOn ? "Live · brands can book you" : "Hidden · Instant is off"}
          </span>
          <h1>
            Be the one
            <br />
            they book
          </h1>
        </div>
        <div className="ch3-art" aria-hidden="true">
          <i className="ring r1" />
          <ClayScriptPad />
          <ClayTripodCamera />
          <i className="ring r2" />
          <ClayLavMic />
          <Sparkle size={16} className="ch3-spark k1 cfx-twinkle" />
          <Sparkle size={11} color="#fff" className="ch3-spark k2 cfx-twinkle" />
        </div>

        <div className="ch3-pulse">
          <div className="ch3-pulse-cell">
            <small>This week</small>
            <strong>
              <CountUp value={weekCounts.reduce((a, b) => a + b, 0)} />
            </strong>
            <MiniBars values={weekCounts} labels={week.map((d) => d.weekday.slice(0, 1))} highlight={todayIndex} />
          </div>
          <button type="button" className="ch3-pulse-cell ch3-next" onClick={next ? () => openLiveBooking(next.b.id) : props.onAvailability}>
            <small>{nextLabel.kicker}</small>
            <strong className={next?.b.status === "in_progress" ? "is-live" : ""}>
              {next?.b.status === "in_progress" && <i className="ch3-rec" aria-hidden="true" />}
              {nextLabel.title}
            </strong>
            <em>{nextLabel.sub}</em>
            <span className="ch3-faces" aria-label={`${brands.length} brands working with you`}>
              {brands.slice(0, 3).map((brand, i) => (
                <span key={brand} className={`f${i}`}>
                  {brand.slice(0, 1).toUpperCase()}
                </span>
              ))}
              {brands.length > 3 && <span className="more">+{brands.length - 3}</span>}
              {brands.length === 0 && <b className="ghost">+</b>}
            </span>
          </button>
        </div>
        <div className="ch3-hero-actions">
          <button
            type="button"
            className={`ch3-instant${instantOn ? " on" : ""}`}
            onClick={() => {
              haptic.light();
              props.onToggleInstant();
            }}
            disabled={instantBusy}
            aria-pressed={instantOn}
            aria-label={instantOn ? "Turn Instant off" : "Turn Instant on"}
          >
            <Icon name="trending" size={16} />
            Instant
            <span className="ch3-switch" aria-hidden="true">
              <motion.b layout transition={{ type: "spring", bounce: 0.25, duration: 0.35 }} />
            </span>
          </button>
          <button type="button" className="ch3-ghost" onClick={props.onAvailability}>
            <Icon name="calendar" size={16} />
            Availability
          </button>
        </div>
        {instantError ? <p className="ch3-error">{instantError}</p> : null}
      </section>

      <div className="ch3-week" role="tablist" aria-label="This week">
        {week.map((d) => {
          const isSel = d.iso === selected;
          return (
            <button
              key={d.iso}
              type="button"
              role="tab"
              aria-selected={isSel}
              className={`${isSel ? "sel" : ""}${d.iso < todayIso ? " past" : ""}`}
              onClick={() => {
                if (!isSel) haptic.selection();
                setSelected(d.iso);
              }}
            >
              {isSel && <motion.span className="ch3-week-pill" layoutId="ch3-week-pill" transition={{ type: "spring", bounce: 0.2, duration: 0.4 }} />}
              <i className={busyDays.has(d.iso) ? "dot" : ""} />
              <span>{d.weekday}</span>
              <b>{d.day}</b>
            </button>
          );
        })}
      </div>

      <div className="ch3-plan-head">
        <h2>
          Your plan
          {plan.length > 0 && <span className="ch3-count">{plan.length}</span>}
        </h2>
        <button type="button" onClick={props.onWork}>
          See all <Icon name="arrow" size={14} />
        </button>
      </div>

      <div className="ch3-plan">
        {first ? (
          <PlanCard b={first.b} day={first.day} tone="orange" big />
        ) : (
          <button type="button" className="ch3-card orange big ch3-empty" onClick={props.onAvailability}>
            <span className="ch3-chip">Free</span>
            <strong>Nothing booked {selected === todayIso ? "today" : `from ${prettyDay(selected)}`}</strong>
            <small>Open more days or turn on Instant so brands can book you.</small>
            <span className="ch3-card-foot">
              <span className="ch3-mini">
                <Icon name="calendar" size={16} />
              </span>
              <span>
                <em>Next step</em>
                <b>Set availability</b>
              </span>
            </span>
          </button>
        )}
        {second ? (
          <PlanCard b={second.b} day={second.day} tone="sky" />
        ) : (
          <button type="button" className="ch3-card sky ch3-balance" onClick={props.onEarnings}>
            <span className="ch3-chip">Balance</span>
            <strong>
              <CountUp value={available} format={(n) => formatInr(Math.round(n))} />
            </strong>
            <small>Ready to withdraw</small>
            <span className="ch3-orb" aria-hidden="true" />
          </button>
        )}
        <button type="button" className="ch3-card pink ch3-socials" onClick={props.onSocials} aria-label="Social accounts">
          <span>
            <Icon name="instagram" size={19} />
          </span>
          <span>
            <Icon name="youtube" size={19} />
          </span>
          <span className="count">{socialsConnected ? `${socialsConnected} linked` : "Link"}</span>
        </button>
      </div>
    </div>
  );
}

function PlanCard({ b, day, tone, big = false }: { b: Booking; day: string; tone: "orange" | "sky"; big?: boolean }) {
  const brand = b.brandName || "Brand";
  const status =
    b.status === "in_progress" && b.shotAt
      ? "Content"
      : b.status === "accepted" && b.confirm && !b.confirm.paidAt
        ? "Confirming"
        : STATUS_PILL[b.status] || b.status;
  const amount = b.money?.payout ?? b.creatorFee ?? b.price;
  return (
    <button
      type="button"
      className={`ch3-card ${tone}${big ? " big" : ""}`}
      onClick={() => openLiveBooking(b.id)}
      aria-label={`${b.deliverable} with ${brand}, ${status}`}
    >
      <span className="ch3-chip">{status}</span>
      <strong>{b.deliverable}</strong>
      <span className="ch3-lines">
        <small>
          {prettyDay(day)}
          {b.time ? ` · ${b.time}` : ""}
        </small>
        {b.location ? <small>{b.location.split(",")[0]}</small> : null}
      </span>
      <StageTrack status={b.status} />
      {big ? (
        <span className="ch3-card-foot">
          <span className="ch3-mini">{brand.slice(0, 1).toUpperCase()}</span>
          <span>
            <em>{formatInr(amount)}</em>
            <b>{brand}</b>
          </span>
        </span>
      ) : null}
    </button>
  );
}

const STAGES = ["Requested", "Booked", "Shooting", "Delivered"] as const;
const STAGE_OF: Partial<Record<Booking["status"], number>> = { pending: 0, accepted: 1, in_progress: 2, delivered: 3 };

/** Four-step booking progress: done steps solid, the live step shimmers. */
export function StageTrack({ status }: { status: Booking["status"] }) {
  const at = STAGE_OF[status] ?? 0;
  return (
    <span className="ch3-track" role="img" aria-label={`Step ${at + 1} of 4: ${STAGES[at]}`}>
      <span className="ch3-track-bar">
        {STAGES.map((label, i) => (
          <i key={label} className={i < at ? "done" : i === at ? "now" : ""} />
        ))}
      </span>
    </span>
  );
}
