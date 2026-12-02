import { Icon } from "../../lib/icons";

export type BookingSearchMode = "instant" | "schedule";

const MODE_KEY = "orbit.bookingSearchMode";

export function loadBookingSearchMode(fallback: BookingSearchMode = "instant"): BookingSearchMode {
  try {
    const value = sessionStorage.getItem(MODE_KEY);
    return value === "schedule" || value === "instant" ? value : fallback;
  } catch {
    return fallback;
  }
}

export function saveBookingSearchMode(mode: BookingSearchMode) {
  try {
    sessionStorage.setItem(MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

/** Brand home: Available now ↔ Schedule */
export function BrandAvailabilityHook({
  mode,
  onChange,
  liveCount,
  onPrimary,
}: {
  mode: BookingSearchMode;
  onChange: (mode: BookingSearchMode) => void;
  liveCount: number;
  onPrimary?: () => void;
}) {
  const setMode = (next: BookingSearchMode) => {
    saveBookingSearchMode(next);
    onChange(next);
  };

  return (
    <section className="avail-hook avail-hook--brand" aria-label="Booking mode">
      <div className="avail-hook-switch" role="tablist" aria-label="Booking mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "instant"}
          className={mode === "instant" ? "active" : ""}
          onClick={() => setMode("instant")}
        >
          Available now
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "schedule"}
          className={mode === "schedule" ? "active" : ""}
          onClick={() => setMode("schedule")}
        >
          Schedule
        </button>
      </div>
      <div className="avail-hook-note">
        <span>
          {mode === "instant"
            ? `${Math.max(liveCount, 0)} creators ready now`
            : "Book creators for a later date"}
        </span>
        {onPrimary ? (
          <button type="button" className="avail-hook-cta" onClick={onPrimary}>
            Search <Icon name="arrow" size={13} />
          </button>
        ) : null}
      </div>
    </section>
  );
}
