import { useEffect, useMemo, useState } from "react";
import { HeaderArt, EmptyArt } from "./creatorArt";
import { createPortal } from "react-dom";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import { BookingDetailSheet } from "../bookings/BookingDetailSheet";
import {
  buildMonthCells,
  parseBookingDate,
  parseIsoDate,
  startOfDay,
  toIsoDate,
} from "../../lib/availability";
import { formatIstLong } from "../../lib/istDate";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import type { WorkItem } from "../../types";

type WorkTab = "active" | "applications" | "completed";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function sameDay(a: Date, b: Date) {
  return toIsoDate(a) === toIsoDate(b);
}

function dayKey(value: Date) {
  return toIsoDate(value);
}

/** Parse ISO or seed-style dues like "28 Jun" into an IST calendar day. */
function parseDue(due: string, _reference?: Date): Date | null {
  const raw = String(due || "").trim();
  if (!raw) return null;
  const iso = parseIsoDate(raw);
  if (iso) return iso;
  return parseBookingDate(raw, "scheduled");
}

/** "5 Dec" for a due date, or the raw text if it can't be read. */
function shortDue(due: string) {
  const d = parseDue(due);
  return d ? d.toLocaleString("en-IN", { day: "numeric", month: "short" }) : due;
}

function formatLongDate(value: Date) {
  return formatIstLong(value);
}

export function CreatorWorkScreen({
  onOpenOpportunities,
  onChat,
}: {
  onOpenOpportunities?: () => void;
  onChat?: (threadId: string) => void;
}) {
  const [tab, setTab] = useState<WorkTab>("active");
  const [list, setList] = useState<WorkItem[]>([]);
  const [allItems, setAllItems] = useState<WorkItem[]>([]);
  const [counts, setCounts] = useState({ active: 0, applications: 0, completed: 0 });
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  useOrbitOverlay(Boolean(openId));
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [monthCursor, setMonthCursor] = useState(() => startOfDay(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(() => startOfDay(new Date()));
  const [calendarLoading, setCalendarLoading] = useState(false);

  const today = useMemo(() => startOfDay(new Date()), []);

  const refresh = async (bucket = tab) => {
    const data = await api.myWork(bucket);
    setList(data.items);
    setCounts({
      active: data.counts.active || 0,
      applications: data.counts.applications || 0,
      completed: data.counts.completed || 0,
    });
  };

  const loadCalendarItems = async () => {
    setCalendarLoading(true);
    try {
      const data = await api.myWork();
      setAllItems(data.items || []);
      setCounts({
        active: data.counts.active || 0,
        applications: data.counts.applications || 0,
        completed: data.counts.completed || 0,
      });
    } catch {
      setNotice("Couldn’t load calendar deadlines. Try again.");
    } finally {
      setCalendarLoading(false);
    }
  };

  useEffect(() => {
    let alive = true;
    setNotice("");
    refresh(tab).catch(() => {
      if (!alive) return;
      setNotice("Couldn’t load your campaigns. Try again in a moment.");
    });
    return () => {
      alive = false;
    };
  }, [tab]);

  const deadlinesByDay = useMemo(() => {
    const map = new Map<string, WorkItem[]>();
    for (const item of allItems) {
      const due = parseDue(item.due, today);
      if (!due) continue;
      const key = dayKey(due);
      const bucket = map.get(key) || [];
      bucket.push(item);
      map.set(key, bucket);
    }
    return map;
  }, [allItems, today]);

  const monthCells = useMemo(() => buildMonthCells(monthCursor), [monthCursor]);

  const selectedItems = useMemo(() => {
    return deadlinesByDay.get(dayKey(selectedDay)) || [];
  }, [deadlinesByDay, selectedDay]);

  const datedItems = useMemo(() => {
    return allItems
      .map((item) => ({ item, due: parseDue(item.due, today) }))
      .filter((entry): entry is { item: WorkItem; due: Date } => Boolean(entry.due))
      .sort((a, b) => a.due.getTime() - b.due.getTime());
  }, [allItems, today]);

  const upcoming = useMemo(() => {
    const future = datedItems.filter((entry) => entry.due.getTime() >= today.getTime());
    if (future.length) return future.slice(0, 4);
    return [...datedItems].reverse().slice(0, 4);
  }, [datedItems, today]);

  const monthDeadlineCount = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    let count = 0;
    deadlinesByDay.forEach((items, key) => {
      const [y, m] = key.split("-").map(Number);
      if (y === year && m === month + 1) count += items.length;
    });
    return count;
  }, [deadlinesByDay, monthCursor]);

  const openCalendar = async (focus?: Date) => {
    setCalendarOpen(true);
    setCalendarLoading(true);
    try {
      const data = await api.myWork();
      const items = data.items || [];
      setAllItems(items);
      setCounts({
        active: data.counts.active || 0,
        applications: data.counts.applications || 0,
        completed: data.counts.completed || 0,
      });

      const dated = items
        .map((item) => ({ item, due: parseDue(item.due, today) }))
        .filter((entry): entry is { item: WorkItem; due: Date } => Boolean(entry.due))
        .sort((a, b) => a.due.getTime() - b.due.getTime());

      let focusDay = focus ? startOfDay(focus) : null;
      if (!focusDay) {
        const future = dated.find((entry) => entry.due.getTime() >= today.getTime());
        focusDay = future?.due || dated[0]?.due || today;
      }
      setMonthCursor(new Date(focusDay.getFullYear(), focusDay.getMonth(), 1));
      setSelectedDay(focusDay);
    } catch {
      setNotice("Couldn’t load calendar deadlines. Try again.");
      setMonthCursor(new Date(today.getFullYear(), today.getMonth(), 1));
      setSelectedDay(today);
    } finally {
      setCalendarLoading(false);
    }
  };

  const jumpToCampaign = (item: WorkItem) => {
    setCalendarOpen(false);
    setTab(item.bucket);
    setOpenId(item.id);
    setNotice(`Opened ${item.brand} · ${item.title}`);
  };

  const accept = async (item: WorkItem) => {
    if (busyId) return;
    setBusyId(item.id);
    setNotice("");
    try {
      if (item.bookingId) {
        await api.acceptBooking(item.bookingId);
      } else {
        await api.acceptWork(item.id);
      }
      await refresh(tab);
      if (calendarOpen) await loadCalendarItems();
      setNotice(`You’re confirmed on ${item.brand}.`);
      setOpenId(item.id);
    } catch {
      setNotice("Could not confirm this booking. Try again.");
    } finally {
      setBusyId(null);
    }
  };

  const decline = async (item: WorkItem) => {
    if (busyId || !item.bookingId) return;
    setBusyId(item.id);
    setNotice("");
    try {
      await api.declineBooking(item.bookingId);
      await refresh(tab);
      if (calendarOpen) await loadCalendarItems();
      setNotice(`Declined ${item.brand}. Moved to Completed.`);
      setOpenId(null);
    } catch {
      setNotice("Could not decline this booking. Try again.");
    } finally {
      setBusyId(null);
    }
  };

  const openItem =
    (openId && (list.find((item) => item.id === openId) || allItems.find((item) => item.id === openId))) ||
    null;

  if (calendarOpen) {
    return (
      <div className="screen creator-work-screen work-calendar-screen">
        <StatusBar />
        <header className="creator-overlay-head work-calendar-head">
          <button
            className="round-button work-back-btn"
            type="button"
            aria-label="Back to campaigns"
            onClick={() => setCalendarOpen(false)}
          >
            <Icon name="back" size={18} />
          </button>
          <div>
            <small>SCHEDULE</small>
            <h1>Deadlines</h1>
          </div>
          <button
            className="round-button work-today-btn"
            type="button"
            aria-label="Jump to today"
            onClick={() => {
              setMonthCursor(new Date(today.getFullYear(), today.getMonth(), 1));
              setSelectedDay(today);
            }}
          >
            <Icon name="calendar" size={18} />
          </button>
        </header>

        <section className="work-calendar-summary">
          <div>
            <span>THIS MONTH</span>
            <strong>{monthDeadlineCount}</strong>
            <small>deadline{monthDeadlineCount === 1 ? "" : "s"}</small>
          </div>
          <div>
            <span>UPCOMING</span>
            <strong>{upcoming.length}</strong>
            <small>next on list</small>
          </div>
        </section>

        <section className="work-calendar-card">
          <header>
            <button
              type="button"
              aria-label="Previous month"
              onClick={() =>
                setMonthCursor(
                  new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1),
                )
              }
            >
              <Icon name="chevron" size={16} />
            </button>
            <div>
              <span>DEADLINE CALENDAR</span>
              <strong>
                {MONTH_NAMES[monthCursor.getMonth()]} {monthCursor.getFullYear()}
              </strong>
            </div>
            <button
              type="button"
              aria-label="Next month"
              onClick={() =>
                setMonthCursor(
                  new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1),
                )
              }
            >
              <Icon name="chevron" size={16} />
            </button>
          </header>

          <div className="work-calendar-weekdays">
            {WEEKDAYS.map((label, index) => (
              <span key={`${label}-${index}`}>{label}</span>
            ))}
          </div>

          <div className="work-calendar-grid">
            {monthCells.map((cell, index) => {
              if (!cell) return <span key={`empty-${index}`} className="work-cal-empty" />;
              const items = deadlinesByDay.get(dayKey(cell)) || [];
              const isToday = sameDay(cell, today);
              const isSelected = sameDay(cell, selectedDay);
              const hasDeadline = items.length > 0;
              return (
                <button
                  key={dayKey(cell)}
                  type="button"
                  className={[
                    "work-cal-day",
                    isToday ? "is-today" : "",
                    isSelected ? "is-selected" : "",
                    hasDeadline ? "has-deadline" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => setSelectedDay(cell)}
                >
                  <span>{cell.getDate()}</span>
                  {hasDeadline && (
                    <i style={{ background: items[0]?.color || "var(--lime)" }} />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <div className="work-calendar-day-head">
          <strong>{formatLongDate(selectedDay)}</strong>
          <span>
            {selectedItems.length
              ? `${selectedItems.length} campaign${selectedItems.length === 1 ? "" : "s"}`
              : "No deadlines"}
          </span>
        </div>

        <div className="work-calendar-day-list">
          {calendarLoading && <p className="work-inline-notice">Loading deadlines…</p>}
          {!calendarLoading &&
            selectedItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="work-calendar-event"
                onClick={() => jumpToCampaign(item)}
              >
                <span className="work-calendar-swatch" style={{ background: item.color }} />
                <div>
                  <strong>{item.title}</strong>
                  <small>
                    {item.brand} · {item.status}
                  </small>
                  <em>
                    Due {shortDue(item.due)}
                    {item.bucket === "completed"
                      ? " · Done"
                      : item.bucket === "applications"
                        ? " · Application"
                        : " · Active"}
                  </em>
                </div>
                <Icon name="chevron" size={14} />
              </button>
            ))}
          {!calendarLoading && !selectedItems.length && (
            <div className="empty-inline work-calendar-empty">
              <h3>Clear day</h3>
              <p>No campaign deadlines fall on this date.</p>
            </div>
          )}
        </div>

        {upcoming.length > 0 && (
          <section className="work-calendar-upcoming">
            <header>
              <strong>Coming up</strong>
              <span>{upcoming.length}</span>
            </header>
            {upcoming.map(({ item, due }) => (
              <button
                key={`up-${item.id}`}
                type="button"
                onClick={() => {
                  setMonthCursor(new Date(due.getFullYear(), due.getMonth(), 1));
                  setSelectedDay(due);
                }}
              >
                <div className="deadline-date compact">
                  <strong>{due.getDate()}</strong>
                  <span>{MONTH_NAMES[due.getMonth()].slice(0, 3).toUpperCase()}</span>
                </div>
                <div>
                  <strong>{item.title}</strong>
                  <small>
                    {item.brand} · {item.due}
                  </small>
                </div>
              </button>
            ))}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="screen creator-work-screen sky-page">
      <StatusBar />
      <HeaderArt variant="work" />
      <header className="creator-section-head">
        <div>
          <small>MY WORK</small>
          <h1>Campaigns</h1>
        </div>
        <button
          className="round-button"
          type="button"
          aria-label="Open deadline calendar"
          onClick={() => void openCalendar()}
        >
          <Icon name="calendar" size={18} />
        </button>
      </header>
      <div className="campaign-tabs creator-work-tabs">
        {(
          [
            ["active", "Active", counts.active],
            ["applications", "Applications", counts.applications],
            ["completed", "Completed", counts.completed],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
          >
            {label} <span>{count}</span>
          </button>
        ))}
      </div>
      {tab === "active" && list[0] && (
        <section className="next-deadline">
          <button
            type="button"
            className="deadline-date as-button"
            onClick={() => {
              const due = parseDue(list[0].due, today);
              void openCalendar(due || today);
            }}
          >
            {(() => {
              const due = parseDue(list[0].due, today);
              return (
                <>
                  <strong>{due ? due.getDate() : "—"}</strong>
                  <span>{due ? due.toLocaleString("en-IN", { month: "short" }).toUpperCase() : ""}</span>
                </>
              );
            })()}
          </button>
          <div>
            <span>NEXT DEADLINE</span>
            <strong>{list[0].status}</strong>
            <small>
              {list[0].brand} · {list[0].title}
            </small>
          </div>
          <button
            type="button"
            aria-label="Open next deadline in calendar"
            onClick={() => {
              const due = parseDue(list[0].due, today);
              void openCalendar(due || today);
            }}
          >
            <Icon name="calendar" size={15} />
          </button>
        </section>
      )}
      {notice && <p className="work-inline-notice">{notice}</p>}
      <div className="creator-work-list">
        {list.map((item, index) => (
          <article key={item.id}>
            <div className="work-card-top" style={{ background: item.color }}>
              <span>{item.brand.slice(0, 2).toUpperCase()}</span>
              <b>
                {tab === "completed"
                  ? "DONE"
                  : tab === "applications"
                    ? "APPLIED"
                    : item.needsAccept
                      ? "NEEDS OK"
                      : item.mode === "instant"
                        ? "INSTANT"
                        : "IN PROGRESS"}
              </b>
              <i>{index + 1}</i>
            </div>
            <div className="work-card-body">
              <span>
                {item.brand}
                {item.pay ? ` · ${item.pay}` : ""}
              </span>
              <h3>{item.title}</h3>
              <p>
                <i />
                <strong>{item.status}</strong>
                <b>{item.progress}%</b>
              </p>
              <div>
                <i style={{ width: `${item.progress}%` }} />
              </div>
              <footer>
                <button
                  type="button"
                  className="work-due-chip"
                  onClick={() => {
                    const due = parseDue(item.due, today);
                    void openCalendar(due || today);
                  }}
                >
                  <Icon name="calendar" size={12} />
                  Due {shortDue(item.due)}
                </button>
                <button
                  type="button"
                  className="work-open-btn"
                  onClick={() => setOpenId(item.id)}
                >
                  Open campaign
                  <Icon name="arrow" size={13} />
                </button>
              </footer>
            </div>
          </article>
        ))}
        {!list.length && (
          <div className="work-empty">
            <EmptyArt kind={tab === "completed" ? "check" : tab === "applications" ? "clock" : "briefcase"} />
            <span className="work-empty-icon" aria-hidden="true">
              <Icon name={tab === "completed" ? "check" : tab === "applications" ? "clock" : "briefcase"} size={22} />
            </span>
            <h3>
              {tab === "active" ? "Nothing active right now" : tab === "applications" ? "No pending requests" : "No completed work yet"}
            </h3>
            <p>
              {tab === "active"
                ? "When a brand books you and you accept, the shoot shows up here with its codes and chat."
                : tab === "applications"
                  ? "New booking requests and campaigns you apply to wait here until they're confirmed."
                  : "Finished shoots and their payouts show up here."}
            </p>
            {tab !== "completed" && (
              <button type="button" onClick={onOpenOpportunities}>
                Browse opportunities
              </button>
            )}
            {tab === "active" && counts.completed > 0 && (
              <button type="button" className="ghost" onClick={() => setTab("completed")}>
                See {counts.completed} completed
              </button>
            )}
          </div>
        )}
      </div>

      {openItem?.bookingId && (
        <BookingDetailSheet
          bookingId={openItem.bookingId}
          role="creator"
          onClose={() => {
            setOpenId(null);
            void refresh(tab).catch(() => undefined);
          }}
          onChat={(threadId) => {
            setOpenId(null);
            onChat?.(threadId);
          }}
        />
      )}

      {openItem &&
        !openItem.bookingId &&
        createPortal(
        <div className="sheet-layer work-detail-layer" onClick={() => setOpenId(null)}>
          <div
            className="bottom-sheet work-detail-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-handle" />
            <header className="brief-sheet-head">
              <div>
                <span className="brief-brand-line">
                  {openItem.brand} ·{" "}
                  {openItem.needsAccept
                    ? "NEEDS OK"
                    : openItem.bucket === "applications"
                      ? "APPLICATION"
                      : openItem.bucket === "completed"
                        ? "COMPLETED"
                        : "IN PROGRESS"}
                </span>
                <h2>{openItem.title}</h2>
              </div>
              <button type="button" aria-label="Close campaign" onClick={() => setOpenId(null)}>
                <Icon name="close" size={16} />
              </button>
            </header>

            <div className="brief-hero">
              <span className="brief-mark">{openItem.brand.slice(0, 2).toUpperCase()}</span>
              <div>
                <small>CREATOR PAY</small>
                <strong>{openItem.pay || "—"}</strong>
              </div>
              <div>
                <small>PROGRESS</small>
                <strong>{openItem.progress}%</strong>
              </div>
            </div>

            <div className="brief-meta">
              <span>
                <Icon name="calendar" size={13} /> Due {shortDue(openItem.due)}
              </span>
              {openItem.location && (
                <span>
                  <Icon name="pin" size={13} /> {openItem.location}
                </span>
              )}
              {openItem.mode && (
                <span>{openItem.mode === "instant" ? "Instant" : "Scheduled"}</span>
              )}
            </div>

            <section className="brief-section">
              <h3>Status</h3>
              <p>{openItem.status}</p>
            </section>
            <section className="brief-section">
              <h3>Campaign notes</h3>
              <p>
                {openItem.brief ||
                  `${openItem.brand} · ${openItem.title}. Keep deliverables on track before ${openItem.due}.`}
              </p>
            </section>

            <footer className="work-detail-actions">
              {openItem.needsAccept && (
                <>
                  <button
                    type="button"
                    className="flow-primary"
                    disabled={busyId === openItem.id}
                    onClick={() => void accept(openItem)}
                  >
                    {busyId === openItem.id ? "Confirming…" : "OK to work"}
                  </button>
                  {openItem.bookingId && (
                    <button
                      type="button"
                      className="work-chat-btn work-decline-btn"
                      disabled={busyId === openItem.id}
                      onClick={() => void decline(openItem)}
                    >
                      Decline invite
                    </button>
                  )}
                </>
              )}
              {openItem.threadId && (
                <button
                  type="button"
                  className="work-chat-btn"
                  onClick={() => {
                    onChat?.(openItem.threadId!);
                    setOpenId(null);
                  }}
                >
                  <Icon name="message" size={14} /> Message brand
                </button>
              )}
              <button
                type="button"
                className="work-chat-btn"
                onClick={() => {
                  const due = parseDue(openItem.due, today);
                  setOpenId(null);
                  void openCalendar(due || today);
                }}
              >
                <Icon name="calendar" size={14} /> View on calendar
              </button>
            </footer>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
