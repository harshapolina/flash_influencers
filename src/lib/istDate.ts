/** Orbitly runs on India Standard Time (Asia/Kolkata, UTC+5:30). */

export const IST_TIME_ZONE = "Asia/Kolkata";

function istParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value || "";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday: get("weekday"),
    hour: Number(get("hour") === "24" ? "0" : get("hour")),
    minute: Number(get("minute")),
  };
}

/** Calendar date in IST as YYYY-MM-DD. */
export function toIstIsoDate(date = new Date()) {
  const { year, month, day } = istParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Local Date at noon for a stable IST calendar day (no TZ shift surprises). */
export function istDateFromIso(iso: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) {
    const { year, month, day } = istParts(new Date());
    return new Date(year, month - 1, day, 12, 0, 0, 0);
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
}

export function startOfIstDay(date = new Date()): Date {
  return istDateFromIso(toIstIsoDate(date));
}

export function addIstDays(date: Date, days: number) {
  const base = startOfIstDay(date);
  base.setDate(base.getDate() + days);
  return startOfIstDay(base);
}

/** Mon=1 … Sun=7 in IST. */
export function istWeekdayNumber(date = new Date()) {
  const js = startOfIstDay(date).getDay(); // local date built from IST Y-M-D
  return js === 0 ? 7 : js;
}

export function formatIstLong(date: Date) {
  return startOfIstDay(date).toLocaleDateString("en-IN", {
    timeZone: IST_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function formatIstLabel(date: Date) {
  return startOfIstDay(date).toLocaleDateString("en-GB", {
    timeZone: IST_TIME_ZONE,
    day: "numeric",
    month: "short",
  });
}

export function formatIstMonthYear(date: Date) {
  return startOfIstDay(date).toLocaleDateString("en-IN", {
    timeZone: IST_TIME_ZONE,
    month: "long",
    year: "numeric",
  });
}

export function formatIstTime(date = new Date()) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function istGreeting(date = new Date()) {
  const hour = istParts(date).hour;
  if (hour < 12) return "GOOD MORNING";
  if (hour < 17) return "GOOD AFTERNOON";
  return "GOOD EVENING";
}

/** Real upcoming schedule chips anchored to IST today. */
export function istScheduleOptions(count = 4) {
  const today = startOfIstDay();
  return Array.from({ length: count }, (_, index) => {
    const date = addIstDays(today, index);
    const iso = toIstIsoDate(date);
    let label = formatIstLabel(date);
    if (index === 0) label = "Today";
    else if (index === 1) label = "Tomorrow";
    else {
      label = date.toLocaleDateString("en-IN", {
        timeZone: IST_TIME_ZONE,
        weekday: "short",
      });
    }
    return {
      key: iso,
      iso,
      label,
      dayNumber: String(istParts(date).day),
      fullLabel: formatIstLong(date),
    };
  });
}

export { istParts };
