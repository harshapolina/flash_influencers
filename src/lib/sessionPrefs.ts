export type BookingSearchMode = "instant" | "schedule";

type UserSessionPrefs = {
  instantOn?: boolean;
  bookingMode?: BookingSearchMode;
};

const ROOT_KEY = "orbit.userSessionPrefs.v1";
const BOOKING_MODE_KEY = "orbit.bookingSearchMode";

function readAll(): Record<string, UserSessionPrefs> {
  try {
    const raw = localStorage.getItem(ROOT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, UserSessionPrefs>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(next: Record<string, UserSessionPrefs>) {
  try {
    localStorage.setItem(ROOT_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export function loadUserSessionPrefs(userId: string | null | undefined): UserSessionPrefs {
  if (!userId) return {};
  return readAll()[userId] || {};
}

export function saveUserSessionPrefs(
  userId: string | null | undefined,
  patch: UserSessionPrefs,
) {
  if (!userId) return;
  const all = readAll();
  all[userId] = { ...(all[userId] || {}), ...patch };
  writeAll(all);
}

export function loadBookingSearchMode(fallback: BookingSearchMode = "instant"): BookingSearchMode {
  try {
    const value = localStorage.getItem(BOOKING_MODE_KEY);
    return value === "schedule" || value === "instant" ? value : fallback;
  } catch {
    return fallback;
  }
}

export function saveBookingSearchMode(mode: BookingSearchMode) {
  try {
    localStorage.setItem(BOOKING_MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}
