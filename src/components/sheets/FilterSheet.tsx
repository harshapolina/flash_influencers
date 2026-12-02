import { useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../lib/icons";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import { useAppStore } from "../../store/AppStore";
import type { ExploreFilters } from "../../types";

const categoryMap: Record<string, ExploreFilters["category"]> = {
  "All creators": "all",
  Influencer: "influencer",
  "UGC creator": "ugc",
  Affiliate: "affiliate",
};

const categoryLabel: Record<ExploreFilters["category"], string> = {
  all: "All creators",
  influencer: "Influencer",
  ugc: "UGC creator",
  affiliate: "Affiliate",
};

const CITIES = ["All", "Mumbai", "Bengaluru", "Delhi", "Pune", "Hyderabad"] as const;

const FOLLOWER_PRESETS = [
  { label: "Any", min: 0, max: 10_000_000 },
  { label: "10K–50K", min: 10_000, max: 50_000 },
  { label: "50K–200K", min: 50_000, max: 200_000 },
  { label: "200K+", min: 200_000, max: 10_000_000 },
] as const;

export function FilterSheet({ onClose }: { onClose: () => void }) {
  useOrbitOverlay();
  const { state, setFilters, refreshCreators } = useAppStore();
  const [category, setCategory] = useState(categoryLabel[state.filters.category] || "All creators");
  const [available, setAvailable] = useState(state.filters.availableOnly);
  const [city, setCity] = useState(
    !state.filters.city || state.filters.city === "All" ? "All" : state.filters.city.split(",")[0],
  );
  const [followerPreset, setFollowerPreset] = useState(() => {
    const match = FOLLOWER_PRESETS.find(
      (item) =>
        item.min === state.filters.minFollowers && item.max === state.filters.maxFollowers,
    );
    return match?.label || "Any";
  });
  const [busy, setBusy] = useState(false);

  const apply = async () => {
    const preset = FOLLOWER_PRESETS.find((item) => item.label === followerPreset) || FOLLOWER_PRESETS[0];
    const next: Partial<ExploreFilters> = {
      category: categoryMap[category] || "all",
      city,
      availableOnly: available,
      niche: available
        ? "Available now"
        : state.filters.niche === "Available now"
          ? "For you"
          : state.filters.niche,
      minFollowers: preset.min,
      maxFollowers: preset.max,
    };
    setBusy(true);
    try {
      setFilters(next);
      await refreshCreators("", next);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    const next: Partial<ExploreFilters> = {
      category: "all",
      city: "All",
      availableOnly: false,
      niche: "For you",
      minFollowers: 0,
      maxFollowers: 10_000_000,
      savedOnly: false,
      sort: "match",
    };
    setCategory("All creators");
    setAvailable(false);
    setCity("All");
    setFollowerPreset("Any");
    setBusy(true);
    try {
      setFilters(next);
      await refreshCreators("", next);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="sheet-layer explore-filter-layer" onClick={onClose}>
      <div className="bottom-sheet explore-filter-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <h2>Filters</h2>
          <button type="button" onClick={onClose} aria-label="Close filters">
            <Icon name="close" />
          </button>
        </header>

        <label>CREATOR CATEGORY</label>
        <div className="option-pills">
          {["All creators", "Influencer", "UGC creator", "Affiliate"].map((item) => (
            <button
              type="button"
              className={category === item ? "active" : ""}
              onClick={() => setCategory(item)}
              key={item}
            >
              {item}
            </button>
          ))}
        </div>

        <label>LOCATION</label>
        <div className="option-pills">
          {CITIES.map((item) => (
            <button
              type="button"
              key={item}
              className={city === item ? "active" : ""}
              onClick={() => setCity(item)}
            >
              {item === "All" ? "All cities" : item}
            </button>
          ))}
        </div>

        <label>FOLLOWER RANGE</label>
        <div className="option-pills">
          {FOLLOWER_PRESETS.map((item) => (
            <button
              type="button"
              key={item.label}
              className={followerPreset === item.label ? "active" : ""}
              onClick={() => setFollowerPreset(item.label)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label>AVAILABILITY</label>
        <button
          type="button"
          className="toggle-row"
          onClick={() => setAvailable((current) => !current)}
        >
          <span>
            <strong>Available this week</strong>
            <small>Ready for new bookings</small>
          </span>
          <i className={`toggle ${available ? "active" : ""}`}>
            <b />
          </i>
        </button>

        <div className="explore-filter-actions">
          <button type="button" className="filter-reset" onClick={() => void reset()} disabled={busy}>
            Reset
          </button>
          <button
            type="button"
            className="apply-button"
            onClick={() => void apply()}
            disabled={busy}
          >
            {busy ? "Applying…" : "Show creators"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
