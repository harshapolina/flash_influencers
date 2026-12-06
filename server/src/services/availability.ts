import type { Booking, CreatorAvailability, CreatorProfile } from "../db/types.js";
import {
  formatIstLabel,
  istDateFromIso,
  istWeekdayNumber,
  startOfIstDay,
  toIstIsoDate,
} from "../utils/istDate.js";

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

/**
 * Only a confirmed booking takes the creator's day. A request that hasn't been answered yet doesn't:
 * otherwise one unanswered (or test) request would hide the creator from every brand all day.
 */
const BUSY_BOOKING_STATUSES = new Set(["accepted", "in_progress"]);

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

export function parseLeadDays(leadTime?: string) {
  const match = (leadTime || "3 days").match(/(\d+)/);
  return match ? Number(match[1]) : 3;
}

/** Parse booking labels like "Today", "28 Jun", or ISO dates — always against IST. */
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
      if (match[3]) {
        year = Number(match[3].length === 2 ? `20${match[3]}` : match[3]);
      }
      return startOfDay(new Date(year, month, day, 12, 0, 0, 0));
    }
  }

  const parsed = new Date(`${raw} ${startOfDay().getFullYear()} 12:00:00`);
  if (!Number.isNaN(parsed.getTime())) return startOfDay(parsed);
  return startOfDay();
}

export function formatBookingLabel(date: Date) {
  return formatIstLabel(date);
}

function overrideMap(availability?: CreatorAvailability) {
  return availability?.dayOverrides || {};
}

function personalOnDate(availability: CreatorAvailability | undefined, iso: string) {
  return (availability?.personalBlocks || []).filter((block) => block.date === iso);
}

function googleBusyOnDate(availability: CreatorAvailability | undefined, iso: string) {
  return Boolean(availability?.googleCalendar?.connected && availability.googleCalendar.busyDates?.includes(iso));
}

/**
 * The day a stored booking happens. "Today" / "Tomorrow" / instant bookings are relative to when the
 * booking was made, not to now; otherwise an old instant booking would block every day after it.
 */
export function bookingDay(booking: Pick<Booking, "date" | "bookingType" | "createdAt">) {
  const raw = String(booking.date || "").trim();
  const relative = !raw || /^(today|now|tomorrow)$/i.test(raw);
  if (!relative) return parseBookingDate(raw, "scheduled");
  const made = booking.createdAt ? new Date(booking.createdAt) : new Date();
  const day = startOfDay(Number.isNaN(made.getTime()) ? new Date() : made);
  if (/^tomorrow$/i.test(raw)) day.setDate(day.getDate() + 1);
  return startOfDay(day);
}

export function bookingsOnDate(bookings: Booking[], date: Date) {
  const iso = toIsoDate(date);
  return bookings.filter((booking) => {
    if (!BUSY_BOOKING_STATUSES.has(booking.status)) return false;
    // Once the creator taps "Shoot done" they're free again — the content is made on their own time.
    if (booking.wrappedAt || booking.shotAt) return false;
    return toIsoDate(bookingDay(booking)) === iso;
  });
}

export function resolveDayStatus(
  date: Date,
  availability: CreatorAvailability | undefined,
  bookings: Booking[] = [],
): DayStatus {
  const iso = toIsoDate(date);
  if (bookingsOnDate(bookings, date).length) return "booked";
  if (personalOnDate(availability, iso).length) return "personal";
  if (googleBusyOnDate(availability, iso)) return "google";

  const override = overrideMap(availability)[iso];
  if (override === "unavailable") return "closed";
  if (override === "available") return "open";

  const working = availability?.workingDays?.length
    ? availability.workingDays.includes(weekdayNumber(date))
    : weekdayNumber(date) <= 5;
  return working ? "open" : "closed";
}

export function isCreatorFreeOnDate(
  creator: Pick<CreatorProfile, "available" | "availability">,
  date: Date,
  bookings: Booking[] = [],
  opts: { mode?: "instant" | "scheduled" } = {},
) {
  const availability = creator.availability;

  if (opts.mode === "instant") {
    // Instant toggle is an explicit “free right now” signal — still respect
    // real conflicts (booked / personal / Google), but not weekly hours.
    if (!creator.available) return false;
    if (availability && availability.sameDay === false) return false;
    const status = resolveDayStatus(date, availability, bookings);
    return status === "open" || status === "closed";
  }

  const status = resolveDayStatus(date, availability, bookings);
  if (status !== "open") return false;

  if (opts.mode === "scheduled" && availability) {
    const today = startOfDay(new Date());
    const lead = parseLeadDays(availability.leadTime);
    const minDate = new Date(today);
    minDate.setDate(minDate.getDate() + lead);
    if (date < minDate) return false;
  }

  return true;
}

export function validateAgainstAvailability(
  bookingType: "instant" | "scheduled",
  dateLabel: string,
  creator: Pick<CreatorProfile, "available" | "availability">,
  bookings: Booking[] = [],
) {
  const target = parseBookingDate(dateLabel, bookingType);
  if (!isCreatorFreeOnDate(creator, target, bookings, { mode: bookingType })) {
    const status = resolveDayStatus(target, creator.availability, bookings);
    if (status === "booked") throw new Error("Creator already has a collab booked that day");
    if (status === "google") throw new Error("Creator is busy on Google Calendar that day");
    if (status === "personal") throw new Error("Creator blocked that day for personal work");
    if (bookingType === "instant") {
      throw new Error("Creator is not available for instant booking");
    }
    throw new Error("Selected date is outside the creator’s availability");
  }
}

/** Demo sync: mark a realistic mix of busy weekdays from Google Calendar. */
export function buildGoogleBusyDates(reference = new Date(), seed = 1) {
  const dates: string[] = [];
  const start = startOfDay(reference);
  for (let offset = 0; offset < 45; offset += 1) {
    const day = new Date(start);
    day.setDate(start.getDate() + offset);
    const wd = weekdayNumber(day);
    if (wd > 5) continue;
    const hash = (day.getDate() * 17 + seed * 13 + offset) % 7;
    if (hash === 0 || hash === 3) dates.push(toIsoDate(day));
  }
  return dates;
}

export function buildMonthAgenda(
  month: Date,
  availability: CreatorAvailability | undefined,
  bookings: Booking[] = [],
) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const days: Array<{
    date: string;
    status: DayStatus;
    label: string;
    bookings: Array<{ id: string; title: string; time?: string; brand?: string }>;
    personal: Array<{ id: string; title: string; time?: string }>;
  }> = [];

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = startOfDay(new Date(year, monthIndex, day));
    const iso = toIsoDate(date);
    const status = resolveDayStatus(date, availability, bookings);
    days.push({
      date: iso,
      status,
      label: formatBookingLabel(date),
      bookings: bookingsOnDate(bookings, date).map((b) => ({
        id: b.id,
        title: b.deliverable,
        time: b.time,
        brand: b.brandName,
      })),
      personal: personalOnDate(availability, iso).map((block) => ({
        id: block.id,
        title: block.title,
        time: block.time,
      })),
    });
  }

  return days;
}
