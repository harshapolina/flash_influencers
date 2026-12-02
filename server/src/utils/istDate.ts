/** Orbitly server dates use India Standard Time (Asia/Kolkata). */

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

export function toIstIsoDate(date = new Date()) {
  const { year, month, day } = istParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function istDateFromIso(iso: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return startOfIstDay();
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

export function istWeekdayNumber(date = new Date()) {
  const js = startOfIstDay(date).getDay();
  return js === 0 ? 7 : js;
}

export function formatIstLabel(date: Date) {
  return startOfIstDay(date).toLocaleDateString("en-GB", {
    timeZone: IST_TIME_ZONE,
    day: "numeric",
    month: "short",
  });
}

export { istParts };
