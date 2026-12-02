import type { Booking, Creator, CreatorAvailability } from "../types";
import {
  istDateFromIso,
  istWeekdayNumber,
  startOfIstDay,
  toIstIsoDate,
} from "./istDate";

export type DayStatus = "open" | "closed" | "booked" | "google" | "personal";

const MONTH_LOOKUP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const BUSY_BOOKING_STATUSES = new Set(["pending", "accepted", "in_progress"]);

/** Start of calendar day in IST. */
export function startOfDay(value: Date = new Date()) {
  return startOfIstDay(value);
}

/** YYYY-MM-DD in IST. */
export function toIsoDate(value: Date = new Date()) {
  return toIstIsoDate(value);
}

export function parseIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  return istDateFromIso(value.trim());
}

export function weekdayNumber(date: Date) {
  return istWeekdayNumber(date);
}

export function parseBookingDate(dateLabel: string, bookingType = "scheduled") {
  const raw = String(dateLabel || "").trim();
  if (bookingType === "instant" || /^today$/i.test(raw)) {
    return startOfDay();
  }
  if (/^tomorrow$/i.test(raw)) {
    const tomorrow = startOfDay();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return startOfDay(tomorrow);
  }
  const iso = parseIsoDate(raw);
  if (iso) return iso;
  const match = raw.match(/^(\d{1,2})\s+([A-Za-z]{3})(?:\s+(\d{2,4}))?/);
  if (match) {
    const day = Number(match[1]);
    const month = MONTH_LOOKUP[match[2].toLowerCase()];
    if (day && month != null) {
      const today = startOfDay();
      let year = today.getFullYear();
      if (match[3]) year = Number(match[3].length === 2 ? `20${match[3]}` : match[3]);
      return startOfDay(new Date(year, month, day, 12, 0, 0, 0));
    }
  }
  const parsed = new Date(`${raw} ${startOfDay().getFullYear()} 12:00:00`);
  if (!Number.isNaN(parsed.getTime())) return startOfDay(parsed);
  return startOfDay();
}

export function buildMonthCells(monthCursor: Date) {
  const cursor = startOfDay(monthCursor);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1, 12, 0, 0, 0);
  const startPad = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<Date | null> = [];
  for (let i = 0; i < startPad; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(year, month, day, 12, 0, 0, 0));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function resolveDayStatus(
  date: Date,
  availability?: CreatorAvailability,
  bookings: Booking[] = [],
): DayStatus {
  const iso = toIsoDate(date);
  const booked = bookings.some((booking) => {
    if (!BUSY_BOOKING_STATUSES.has(booking.status)) return false;
    return toIsoDate(parseBookingDate(booking.date, booking.bookingType || "scheduled")) === iso;
  });
  if (booked) return "booked";
  if ((availability?.personalBlocks || []).some((b) => b.date === iso)) return "personal";
  if (availability?.googleCalendar?.connected && availability.googleCalendar.busyDates?.includes(iso)) {
    return "google";
  }
  const override = availability?.dayOverrides?.[iso];
  if (override === "unavailable") return "closed";
  if (override === "available") return "open";
  const working = availability?.workingDays?.length
    ? availability.workingDays.includes(weekdayNumber(date))
    : weekdayNumber(date) <= 5;
  return working ? "open" : "closed";
}

export function isCreatorFreeOnDate(
  creator: Pick<Creator, "available" | "availability">,
  date: Date,
  bookings: Booking[] = [],
  mode: "instant" | "scheduled" = "instant",
) {
  if (resolveDayStatus(date, creator.availability, bookings) !== "open") return false;
  if (mode === "instant") {
    if (!creator.available) return false;
    if (creator.availability && creator.availability.sameDay === false) return false;
  }
  return true;
}

export const DAY_STATUS_LABEL: Record<DayStatus, string> = {
  open: "Open for collabs",
  closed: "Unavailable",
  booked: "Orbitly booking",
  google: "Google Calendar",
  personal: "Personal block",
};
