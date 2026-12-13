import { useCallback, useMemo, useState } from "react";
import { formatInr } from "../../data";
import { openLiveBooking } from "../../lib/bookingEvents";
import { haptic } from "../../lib/haptics";
import { Icon } from "../../lib/icons";
import { toIstIsoDate } from "../../lib/istDate";
import type { Booking, Creator } from "../../types";
import { ongoing, STATUS_PILL } from "../bookings/LiveBookingCard";
import { bookingDay, currentWeek, prettyDay, StageTrack } from "../creator/CreatorHomeTop";
import { ClayLavMic, ClayScriptPad, ClayTripodCamera, CountUp, MiniBars, Sparkle, useNow } from "../creator/creatorArt";
import { motion } from "motion/react";
import "../creator/creatorHome.css";

const DAY = 86_400_000;

type Props = {
  name: string;
  location: string;
  bookings: Booking[];
  online: Creator[];
  campaignsActive: number;
  instantOn: boolean;
  onProfile?: () => void;
  onLocation: () => void;
  onNotifications?: () => void;
  onInstant: () => void;
  onSchedule: () => void;
  onExplore: () => void;
  onCampaigns?: () => void;
  onSearch: (query: string) => void;
  onFilters: () => void;
};

/** Brand home, laid out like the creator home: hello header, clay hero card with this week's
 * pulse, a week strip and the brand's bookings as colour-block cards. */
export function BrandHomeTop(props: Props) {
  const { name, location, online, campaignsActive, instantOn } = props;
  const bookings = useMemo(() => ongoing(props.bookings || []), [props.bookings]);
  const week = useMemo(currentWeek, []);
  const todayIso = toIstIsoDate();
  const [selected, setSelected] = useState(todayIso);
  const [query, setQuery] = useState("");
  const now = useNow();

  // A live booking from an earlier day is still on today's plate.
  const dayOf = useCallback(
    (b: Booking) => {
      const day = bookingDay(b);
      return day < todayIso ? todayIso : day;
    },
    [todayIso],
  );
  const busyDays = useMemo(() => new Set(bookings.map(dayOf)), [bookings, dayOf]);
  const plan = useMemo(
    () =>
      bookings
        .map((b) => ({ b, day: dayOf(b) }))
        .filter((x) => x.day >= selected)
        .sort((a, b) => a.day.localeCompare(b.day)),
    [bookings, selected, dayOf],
  );
  const weekCounts = useMemo(() => week.map((d) => bookings.filter((b) => dayOf(b) === d.iso).length), [bookings, week, dayOf]);
  const todayIndex = week.findIndex((d) => d.iso === todayIso);
  const first = plan[0];
  const second = plan[1];
  const firstName = name.split(" ")[0] || name;
  const city = location.split(",")[0];

  const next = useMemo(() => {
    const live = bookings.find((b) => b.status === "in_progress");
    if (live) return live;
    const booked = bookings
      .filter((b) => b.status === "accepted")
      .sort((a, b) => dayOf(a).localeCompare(dayOf(b)))[0];
    return booked || bookings.find((b) => b.status === "pending") || null;
  }, [bookings, dayOf]);
  const waiting = bookings.filter((b) => b.status === "pending").length;
  const nextLabel = (() => {
    if (!next) return { kicker: "Next shoot", title: "Nothing yet", sub: "Book a creator in minutes" };
    const who = next.creatorName || "Creator";
    if (next.status === "in_progress") return { kicker: "Live now", title: "Shooting", sub: `with ${who}` };
    if (next.status === "pending") {
      const mins = Math.max(0, Math.round((now - Date.parse(next.createdAt || "")) / 60_000));
      return {
        kicker: `${waiting} waiting`,
        title: "Awaiting reply",
        sub: Number.isFinite(mins) ? `${who} · ${mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h`} ago` : who,
      };
    }
    const days = Math.round((Date.parse(dayOf(next)) - Date.parse(todayIso)) / DAY);
    return {
      kicker: "Next shoot",
      title: days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`,
      sub: `${who}${next.time ? ` · ${next.time}` : ""}`,
    };
  })();

  return (
    <div className="ch3 bh3">
      <header className="ch3-head">
        <button className="ch3-avatar" type="button" onClick={props.onProfile} aria-label="Open profile">
          {firstName.slice(0, 1).toUpperCase()}
        </button>
        <button className="ch3-hello" type="button" onClick={props.onLocation} aria-label="Set exact location">
          <strong>Hello, {firstName}</strong>
          <small>
            Today {prettyDay(todayIso)} · {city}
          </small>
        </button>
        <button className="ch3-round" type="button" onClick={props.onNotifications} aria-label="Open notifications">
          <Icon name="bell" size={21} />
          {bookings.length > 0 && <i />}
        </button>
      </header>

      <form
        className="bh3-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSearch(query.trim());
        }}
      >
        <Icon name="search" size={19} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search creators or cities"
          aria-label="Search creators"
        />
        <button type="button" onClick={props.onFilters} aria-label="Search filters">
          <Icon name="filter" size={17} />
        </button>
      </form>

      <section className={`ch3-hero${online.length ? " is-live" : ""}`}>
        <div className="ch3-hero-copy">
          <span className={`ch3-live${online.length ? " on" : ""}`}>
            <i aria-hidden="true" />
            {online.length
              ? `${online.length} ${online.length === 1 ? "creator" : "creators"} free right now`
              : "Nobody free right now · try Schedule"}
          </span>
          <h1>
            Find your
            <br />
            next star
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
          <button
            type="button"
            className="ch3-pulse-cell ch3-next"
            onClick={next ? () => openLiveBooking(next.id) : props.onExplore}
          >
            <small>{nextLabel.kicker}</small>
            <strong className={next?.status === "in_progress" ? "is-live" : ""}>
              {next?.status === "in_progress" && <i className="ch3-rec" aria-hidden="true" />}
              {nextLabel.title}
            </strong>
            <em>{nextLabel.sub}</em>
            <span className="ch3-faces" aria-label={`${online.length} creators free now`}>
              {online.slice(0, 3).map((creator, i) => (
                <span key={creator.id} className={`f${i}`}>
                  {creator.image ? <img src={creator.image} alt="" /> : creator.name.slice(0, 1).toUpperCase()}
                </span>
              ))}
              {online.length > 3 && <span className="more">+{online.length - 3}</span>}
              {online.length === 0 && next && (
                <span className="f0">{(next.creatorName || "C").slice(0, 1).toUpperCase()}</span>
              )}
              {online.length === 0 && !next && <b className="ghost">+</b>}
            </span>
          </button>
        </div>
        <div className="ch3-hero-actions">
          <button
            type="button"
            className={`ch3-instant bh3-instant${instantOn ? " on" : ""}`}
            onClick={() => {
              haptic.light();
              props.onInstant();
            }}
            aria-label="Book a creator instantly"
          >
            <Icon name="trending" size={16} />
            Instant
            <Icon name="arrow" size={15} />
          </button>
          <button type="button" className="ch3-ghost" onClick={props.onSchedule}>
            <Icon name="calendar" size={16} />
            Schedule
          </button>
        </div>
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
              {isSel && (
                <motion.span className="ch3-week-pill" layoutId="bh3-week-pill" transition={{ type: "spring", bounce: 0.2, duration: 0.4 }} />
              )}
              <i className={busyDays.has(d.iso) ? "dot" : ""} />
              <span>{d.weekday}</span>
              <b>{d.day}</b>
            </button>
          );
        })}
      </div>

      <div className="ch3-plan-head">
        <h2>
          Your bookings
          {plan.length > 0 && <span className="ch3-count">{plan.length}</span>}
        </h2>
        <button type="button" onClick={props.onCampaigns}>
          See all <Icon name="arrow" size={14} />
        </button>
      </div>

      <div className="ch3-plan">
        {first ? (
          <BookingCard b={first.b} day={first.day} tone="orange" big />
        ) : (
          <button type="button" className="ch3-card orange big ch3-empty" onClick={props.onExplore}>
            <span className="ch3-chip">Free</span>
            <strong>Nothing booked {selected === todayIso ? "today" : `from ${prettyDay(selected)}`}</strong>
            <small>Book your first shoot</small>
            <span className="ch3-card-foot">
              <span className="ch3-mini">
                <Icon name="search" size={16} />
              </span>
              <span>
                <em>Next step</em>
                <b>Explore creators</b>
              </span>
            </span>
          </button>
        )}
        {second ? (
          <BookingCard b={second.b} day={second.day} tone="sky" />
        ) : (
          <button type="button" className="ch3-card sky ch3-balance" onClick={props.onCampaigns}>
            <span className="ch3-chip">Campaigns</span>
            <strong>
              <CountUp value={campaignsActive} />
            </strong>
            <small>{campaignsActive === 1 ? "Running now" : "Running now"}</small>
            <span className="ch3-orb" aria-hidden="true" />
          </button>
        )}
        <button type="button" className="ch3-card pink ch3-socials bh3-explore" onClick={props.onExplore} aria-label="Explore creators">
          <span>
            <Icon name="search" size={19} />
          </span>
          <span>
            <Icon name="user" size={19} />
          </span>
          <span className="count">Explore</span>
        </button>
      </div>
    </div>
  );
}

function BookingCard({ b, day, tone, big = false }: { b: Booking; day: string; tone: "orange" | "sky"; big?: boolean }) {
  const who = b.creatorName || "Creator";
  const status = STATUS_PILL[b.status] || b.status;
  return (
    <button
      type="button"
      className={`ch3-card ${tone}${big ? " big" : ""}`}
      onClick={() => openLiveBooking(b.id)}
      aria-label={`${b.deliverable} with ${who}, ${status}`}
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
          <span className="ch3-mini">{who.slice(0, 1).toUpperCase()}</span>
          <span>
            <em>{formatInr(b.price)}</em>
            <b>{who}</b>
          </span>
        </span>
      ) : null}
    </button>
  );
}
