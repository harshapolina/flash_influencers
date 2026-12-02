import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import {
  buildMonthCells,
  DAY_STATUS_LABEL,
  parseIsoDate,
  startOfDay,
  toIsoDate,
  type DayStatus,
} from "../../lib/availability";
import { formatIstLong, formatIstMonthYear } from "../../lib/istDate";
import { Icon } from "../../lib/icons";
import type { Creator, CreatorAvailability } from "../../types";

function datesBetween(aIso: string, bIso: string) {
  const a = parseIsoDate(aIso);
  const b = parseIsoDate(bIso);
  if (!a || !b) return [] as string[];
  const start = a.getTime() <= b.getTime() ? a : b;
  const end = a.getTime() <= b.getTime() ? b : a;
  const out: string[] = [];
  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime()) {
    out.push(toIsoDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const WEEK_FULL = [
  ["M", 1],
  ["T", 2],
  ["W", 3],
  ["T", 4],
  ["F", 5],
  ["S", 6],
  ["S", 7],
] as const;
type AgendaDay = {
  date: string;
  status: DayStatus;
  label: string;
  bookings: Array<{ id: string; title: string; time?: string; brand?: string }>;
  personal: Array<{ id: string; title: string; time?: string }>;
};

function defaultAvailability(): CreatorAvailability {
  return {
    workingDays: [1, 2, 3, 4, 5],
    startTime: "09:00",
    endTime: "18:00",
    leadTime: "3 days",
    sameDay: true,
    dayOverrides: {},
    personalBlocks: [],
  };
}

export function CreatorAvailabilityStudio() {
  const [monthCursor, setMonthCursor] = useState(() => startOfDay(new Date()));
  const [selectedIso, setSelectedIso] = useState(() => toIsoDate(startOfDay(new Date())));
  const [creator, setCreator] = useState<Creator | null>(null);
  const [days, setDays] = useState<AgendaDay[]>([]);
  const [summary, setSummary] = useState({
    openDays: 0,
    busyDays: 0,
    closedDays: 0,
    googleConnected: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [blockTitle, setBlockTitle] = useState("");
  const [blockTime, setBlockTime] = useState("14:00");
  const [showSchedule, setShowSchedule] = useState(false);
  const [rangeAnchor, setRangeAnchor] = useState<string | null>(null);
  const [rangeEnd, setRangeEnd] = useState<string | null>(null);
  const [rangeActive, setRangeActive] = useState(false);
  const draggingRef = useRef(false);
  const didDragRef = useRef(false);
  const anchorRef = useRef<string | null>(null);

  const availability = creator?.availability || defaultAvailability();
  const monthKey = `${monthCursor.getFullYear()}-${String(monthCursor.getMonth() + 1).padStart(2, "0")}`;
  const monthCells = useMemo(() => buildMonthCells(monthCursor), [monthCursor]);
  const dayMap = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const selected = dayMap.get(selectedIso);
  const selectedDate = parseIsoDate(selectedIso) || startOfDay(new Date());
  const todayIso = toIsoDate(startOfDay(new Date()));
  const googleOn = Boolean(availability.googleCalendar?.connected);
  const rangeDates = useMemo(() => {
    if (!rangeActive || !rangeAnchor || !rangeEnd) return [] as string[];
    return datesBetween(rangeAnchor, rangeEnd);
  }, [rangeActive, rangeAnchor, rangeEnd]);
  const editableRangeDates = useMemo(
    () =>
      rangeDates.filter((iso) => {
        const status = dayMap.get(iso)?.status;
        return status !== "booked" && status !== "google";
      }),
    [rangeDates, dayMap],
  );

  const flash = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2000);
  };

  const load = async (month = monthKey) => {
    setLoading(true);
    try {
      const data = await api.myAvailabilityCalendar(month);
      setCreator(data.creator);
      setDays(data.days);
      setSummary(data.summary);
    } catch {
      flash("Couldn’t load availability.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(monthKey);
  }, [monthKey]);

  const patch = async (
    body: Parameters<typeof api.updateMyAvailability>[0],
    successMessage: string,
  ) => {
    setSaving(true);
    try {
      const { creator: next } = await api.updateMyAvailability(body);
      setCreator(next);
      await load(monthKey);
      flash(successMessage);
    } catch (error) {
      flash(error instanceof Error ? error.message : "Couldn’t save");
    } finally {
      setSaving(false);
    }
  };

  const toggleWorkingDay = (day: number) => {
    const current = availability.workingDays || [1, 2, 3, 4, 5];
    const workingDays = current.includes(day)
      ? current.filter((d) => d !== day)
      : [...current, day].sort((a, b) => a - b);
    void patch({ workingDays }, "Weekly days updated");
  };

  const clearRange = () => {
    setRangeActive(false);
    setRangeAnchor(null);
    setRangeEnd(null);
    anchorRef.current = null;
    draggingRef.current = false;
    didDragRef.current = false;
  };

  const beginRange = (iso: string) => {
    draggingRef.current = true;
    didDragRef.current = false;
    anchorRef.current = iso;
    setRangeAnchor(iso);
    setRangeEnd(iso);
    setRangeActive(true);
    setSelectedIso(iso);
  };

  const extendRange = (iso: string) => {
    if (!draggingRef.current || !anchorRef.current) return;
    if (iso !== anchorRef.current) didDragRef.current = true;
    setRangeEnd(iso);
  };

  const endRange = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    // Single tap without drag → keep as single-day selection, drop multi range UI.
    if (!didDragRef.current) {
      setRangeActive(false);
      setRangeAnchor(null);
      setRangeEnd(null);
      anchorRef.current = null;
    }
  };

  useEffect(() => {
    const up = () => endRange();
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  const applyRangeStatus = async (status: "available" | "unavailable") => {
    if (!editableRangeDates.length) {
      flash("No editable days in this selection");
      return;
    }
    const overrides: Record<string, "available" | "unavailable"> = {
      ...(availability.dayOverrides || {}),
    };
    const working = availability.workingDays || [1, 2, 3, 4, 5];
    for (const iso of editableRangeDates) {
      const date = parseIsoDate(iso);
      if (!date) continue;
      const wd = date.getDay() === 0 ? 7 : date.getDay();
      const weeklyOpen = working.includes(wd);
      // Clear override when it matches the weekly default.
      if ((status === "available" && weeklyOpen) || (status === "unavailable" && !weeklyOpen)) {
        delete overrides[iso];
      } else {
        overrides[iso] = status;
      }
    }
    await patch(
      { dayOverrides: overrides },
      status === "unavailable"
        ? `${editableRangeDates.length} days marked unavailable`
        : `${editableRangeDates.length} days marked available`,
    );
    clearRange();
  };

  const toggleSelectedDay = () => {
    if (!selected || selected.status === "booked" || selected.status === "google") return;
    void patch({ toggleDate: { date: selectedIso } }, "Day updated");
  };

  const addPersonalBlock = () => {
    if (!blockTitle.trim()) return;
    void patch(
      {
        addPersonalBlock: {
          date: selectedIso,
          title: blockTitle.trim(),
          time: blockTime || undefined,
        },
      },
      "Block added",
    );
    setBlockTitle("");
  };

  const applyWeekToMonth = async () => {
    const overrides: Record<string, "available" | "unavailable"> = {
      ...(availability.dayOverrides || {}),
    };
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const working = availability.workingDays || [1, 2, 3, 4, 5];
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day);
      const iso = toIsoDate(date);
      const status = dayMap.get(iso)?.status;
      if (status === "booked" || status === "google" || status === "personal") continue;
      const wd = date.getDay() === 0 ? 7 : date.getDay();
      if (working.includes(wd)) delete overrides[iso];
      else overrides[iso] = "unavailable";
    }
    await patch({ dayOverrides: overrides }, "Month updated from weekly schedule");
  };

  const canEditDay = selected && selected.status !== "booked" && selected.status !== "google";

  return (
    <div className={`av-studio ${loading ? "is-loading" : ""}`}>
      {/* 1. Status */}
      <section className="av-card av-status">
        <div className="av-status-top">
          <div>
            <p className="av-kicker">This month</p>
            <h2 className="av-title">
              {summary.openDays} open
              <span>
                · {summary.busyDays} busy · {summary.closedDays} off
              </span>
            </h2>
          </div>
        </div>
        <button
          type="button"
          className={`av-instant ${availability.sameDay ? "on" : ""}`}
          disabled={saving}
          onClick={() => {
            const next = !availability.sameDay;
            void patch(
              { sameDay: next, available: next },
              next ? "Instant booking on" : "Instant booking off",
            );
          }}
        >
          <div>
            <strong>Instant booking</strong>
            <small>{availability.sameDay ? "Brands can book you today" : "Hidden from Instant search"}</small>
          </div>
          <i>
            <b />
          </i>
        </button>
      </section>

      {/* 2. Calendar */}
      <section className="av-card av-calendar">
        <header className="av-calendar-head">
          <button
            type="button"
            className="av-nav"
            aria-label="Previous month"
            onClick={() => {
              clearRange();
              setMonthCursor(
                startOfDay(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1)),
              );
            }}
          >
            <Icon name="chevron" size={16} />
          </button>
          <h3>
            {formatIstMonthYear(monthCursor)}
          </h3>
          <button
            type="button"
            className="av-nav av-nav-next"
            aria-label="Next month"
            onClick={() => {
              clearRange();
              setMonthCursor(
                startOfDay(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1)),
              );
            }}
          >
            <Icon name="chevron" size={16} />
          </button>
        </header>

        <p className="av-hint">Drag across dates to select a range</p>

        <div className="av-weekdays">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div
          className={`av-grid${rangeActive ? " is-selecting" : ""}`}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            const el = document.elementFromPoint(e.clientX, e.clientY);
            const btn = el?.closest?.("[data-iso]") as HTMLElement | null;
            if (btn?.dataset.iso) extendRange(btn.dataset.iso);
          }}
          onPointerUp={() => endRange()}
        >
          {monthCells.map((cell, index) => {
            if (!cell) return <span key={`pad-${index}`} className="av-pad" />;
            const iso = toIsoDate(cell);
            const status = dayMap.get(iso)?.status || "closed";
            const inRange = rangeDates.includes(iso);
            const locked = status === "booked" || status === "google";
            return (
              <button
                key={iso}
                type="button"
                data-iso={iso}
                className={`av-day is-${status}${iso === selectedIso && !rangeActive ? " is-selected" : ""}${iso === todayIso ? " is-today" : ""}${inRange ? " is-range" : ""}${locked ? " is-locked" : ""}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  beginRange(iso);
                  if (locked) {
                    flash(
                      status === "booked"
                        ? "Locked by an Orbitly booking"
                        : "Busy on Google Calendar",
                    );
                  }
                }}
              >
                {cell.getDate()}
              </button>
            );
          })}
        </div>

        {rangeActive && rangeDates.length > 1 ? (
          <div className="av-range-bar">
            <div>
              <strong>{editableRangeDates.length} days selected</strong>
              <small>
                {rangeDates.length !== editableRangeDates.length
                  ? `${rangeDates.length - editableRangeDates.length} locked skipped`
                  : "Ready to update"}
              </small>
            </div>
            <div className="av-range-actions">
              <button
                type="button"
                className="av-btn solid"
                disabled={saving || !editableRangeDates.length}
                onClick={() => void applyRangeStatus("unavailable")}
              >
                Mark unavailable
              </button>
              <button
                type="button"
                className="av-btn"
                disabled={saving || !editableRangeDates.length}
                onClick={() => void applyRangeStatus("available")}
              >
                Mark available
              </button>
              <button type="button" className="av-btn" onClick={clearRange}>
                Clear
              </button>
            </div>
          </div>
        ) : (
          <div className="av-legend">
            <span>
              <i className="is-open" /> Open
            </span>
            <span>
              <i className="is-closed" /> Off
            </span>
            <span>
              <i className="is-busy" /> Busy
            </span>
          </div>
        )}
      </section>

      {/* 3. Selected day */}
      <section className="av-card av-day-panel">
        <header>
          <div>
            <p className="av-kicker">Selected day</p>
            <h3>
              {formatIstLong(selectedDate)}
            </h3>
          </div>
          <span className={`av-badge is-${selected?.status || "closed"}`}>
            {DAY_STATUS_LABEL[selected?.status || "closed"]}
          </span>
        </header>

        {(selected?.bookings.length || 0) > 0 && (
          <ul className="av-list">
            {selected?.bookings.map((booking) => (
              <li key={booking.id}>
                <Icon name="briefcase" size={15} />
                <div>
                  <strong>{booking.title}</strong>
                  <small>
                    {booking.brand || "Brand"}
                    {booking.time ? ` · ${booking.time}` : ""}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        )}

        {(selected?.personal.length || 0) > 0 && (
          <ul className="av-list">
            {selected?.personal.map((block) => (
              <li key={block.id}>
                <Icon name="calendar" size={15} />
                <div>
                  <strong>{block.title}</strong>
                  <small>{block.time || "All day"}</small>
                </div>
                <button
                  type="button"
                  className="av-icon-btn"
                  onClick={() => patch({ removePersonalBlockId: block.id }, "Block removed")}
                  aria-label="Remove"
                >
                  <Icon name="close" size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {canEditDay && (
          <div className="av-day-actions">
            <button type="button" className="av-btn" disabled={saving} onClick={toggleSelectedDay}>
              {selected.status === "open" || selected.status === "personal"
                ? "Mark unavailable"
                : "Mark available"}
            </button>
          </div>
        )}

        {canEditDay && (
          <div className="av-block-form">
            <p className="av-kicker">Personal block</p>
            <div className="av-block-row">
              <input
                value={blockTitle}
                onChange={(e) => setBlockTitle(e.target.value)}
                placeholder="e.g. Travel / shoot"
              />
              <input type="time" value={blockTime} onChange={(e) => setBlockTime(e.target.value)} />
              <button
                type="button"
                className="av-btn solid"
                disabled={saving || !blockTitle.trim()}
                onClick={addPersonalBlock}
              >
                Add
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 4. Weekly defaults */}
      <section className="av-card av-weekly">
        <button
          type="button"
          className={`av-section-toggle ${showSchedule ? "open" : ""}`}
          onClick={() => setShowSchedule((v) => !v)}
        >
          <div>
            <p className="av-kicker">Weekly defaults</p>
            <strong>
              {(availability.workingDays || []).length} days · {availability.startTime}–
              {availability.endTime}
            </strong>
          </div>
          <Icon name="chevron" size={15} />
        </button>

        {showSchedule && (
          <div className="av-weekly-body">
            <div className="av-week-picks">
              {WEEK_FULL.map(([letter, day]) => (
                <button
                  key={`${letter}-${day}`}
                  type="button"
                  className={(availability.workingDays || []).includes(day) ? "on" : ""}
                  disabled={saving}
                  onClick={() => toggleWorkingDay(day)}
                >
                  {letter}
                </button>
              ))}
            </div>

            <div className="av-hours">
              <label>
                Start
                <input
                  type="time"
                  value={availability.startTime}
                  disabled={saving}
                  onChange={(e) => void patch({ startTime: e.target.value }, "Start time saved")}
                />
              </label>
              <label>
                End
                <input
                  type="time"
                  value={availability.endTime}
                  disabled={saving}
                  onChange={(e) => void patch({ endTime: e.target.value }, "End time saved")}
                />
              </label>
              <label>
                Notice
                <select
                  value={availability.leadTime}
                  disabled={saving}
                  onChange={(e) => void patch({ leadTime: e.target.value }, "Notice saved")}
                >
                  <option>1 day</option>
                  <option>3 days</option>
                  <option>7 days</option>
                  <option>14 days</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              className="av-btn"
              disabled={saving}
              onClick={() => void applyWeekToMonth()}
            >
              Apply week to this month
            </button>
          </div>
        )}
      </section>

      {/* 5. Google */}
      <section className="av-card av-google">
        <div className="av-google-copy">
          <p className="av-kicker">Calendar sync</p>
          <strong>{googleOn ? "Google Calendar connected" : "Google Calendar"}</strong>
          <small>
            {googleOn
              ? `${availability.googleCalendar?.email || "Connected"} · busy days stay hidden`
              : "Busy events automatically hide you from brands"}
          </small>
        </div>
        <div className="av-google-actions">
          {googleOn ? (
            <>
              <button
                type="button"
                className="av-btn solid"
                disabled={saving}
                onClick={() => patch({ googleCalendarAction: "sync" }, "Synced")}
              >
                Sync
              </button>
              <button
                type="button"
                className="av-btn"
                disabled={saving}
                onClick={() => patch({ googleCalendarAction: "disconnect" }, "Disconnected")}
              >
                Disconnect
              </button>
            </>
          ) : (
            <button
              type="button"
              className="av-btn solid"
              disabled={saving}
              onClick={() => patch({ googleCalendarAction: "connect" }, "Connected")}
            >
              Connect
            </button>
          )}
        </div>
      </section>

      {toast && <div className="flow-toast">{toast}</div>}
    </div>
  );
}
