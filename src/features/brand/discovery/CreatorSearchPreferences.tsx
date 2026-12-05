import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../../lib/icons";
import { useAppStore } from "../../../store/AppStore";
import type { IconName } from "../../../types";
import { PreciseLocationSheet } from "../../bookings/PreciseLocationSheet";
import "../../bookings/bookings.css";

const RADIUS_PRESETS = [1, 2, 3, 5, 10, 25];

function sheetHeight() {
  return Math.min(window.innerHeight - 10, Math.round(window.innerHeight * 0.92));
}

export type SearchPrefs = {
  niches: string[];
  platforms: string[];
  radiusKm: number;
  budget: number;
  count: number;
};

export function CreatorSearchPreferences({
  mode,
  scheduledDay,
  onClose,
  onSearch,
}: {
  mode: "instant" | "schedule";
  scheduledDay: string;
  onClose: () => void;
  onSearch: (prefs: SearchPrefs) => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const [purpose, setPurpose] = useState("Brand awareness");
  const [categories, setCategories] = useState(["Fashion"]);
  const [platforms, setPlatforms] = useState(["Instagram"]);
  const [creatorTypes, setCreatorTypes] = useState(["Micro"]);
  const [deliverables, setDeliverables] = useState(["Reel"]);
  const [radius, setRadius] = useState(25);
  const [budget, setBudget] = useState(50000);
  const [count, setCount] = useState(5);
  const [collaboration, setCollaboration] = useState("Paid");
  const [dragging, setDragging] = useState(false);
  const { state, setExactLocation } = useAppStore();
  const [locationOpen, setLocationOpen] = useState(false);
  const locationLabel =
    state.location?.street ||
    state.location?.city ||
    state.location?.label ||
    (state.locationStatus === "loading" ? "Detecting…" : "Near you");
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startTranslate: number;
  } | null>(null);
  const translateRef = useRef(0);

  const setTranslate = (next: number) => {
    const value = Math.max(0, next);
    translateRef.current = value;
    if (sheetRef.current) {
      sheetRef.current.style.transform = value ? `translate3d(0, ${value}px, 0)` : "";
    }
  };

  const onHandlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startTranslate: translateRef.current,
    };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onHandlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dy = event.clientY - drag.startY;
    setTranslate(drag.startTranslate + Math.max(0, dy));
  };

  const onHandlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
    if (translateRef.current > 110) {
      onClose();
      return;
    }
    setTranslate(0);
  };

  useEffect(() => {
    document.body.classList.add("orbit-overlay-open");
    const apply = () => {
      if (sheetRef.current) sheetRef.current.style.height = `${sheetHeight()}px`;
    };
    apply();
    window.addEventListener("resize", apply);
    return () => {
      document.body.classList.remove("orbit-overlay-open");
      window.removeEventListener("resize", apply);
    };
  }, []);

  const toggle = (
    value: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
  ) =>
    setter((items) =>
      items.includes(value) ? items.filter((item) => item !== value) : [...items, value],
    );

  const sheet = (
    <div
      className="preference-layer"
      role="dialog"
      aria-modal="true"
      aria-label="Optional preferences"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`preference-sheet${dragging ? " is-dragging" : ""}`}
        ref={sheetRef}
      >
        <div
          className="preference-handle"
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={onHandlePointerEnd}
          onPointerCancel={onHandlePointerEnd}
          aria-hidden="true"
        />

        <header>
          <div>
            <span>OPTIONAL · SKIP ANYTIME</span>
            <h2>Tune your match</h2>
            <p>
              {mode === "instant"
                ? "Available now · smart defaults already applied"
                : `Scheduled for ${scheduledDay}`}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close preferences">
            <Icon name="close" size={17} />
          </button>
        </header>

        <div className="preference-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={!advanced}
            className={!advanced ? "active" : ""}
            onClick={() => setAdvanced(false)}
          >
            Essentials
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={advanced}
            className={advanced ? "active" : ""}
            onClick={() => setAdvanced(true)}
          >
            More filters
          </button>
        </div>

        <div className="preference-scroll">
          {!advanced ? (
            <div className="quick-preferences">
              <label className="preference-field">
                <span>
                  CAMPAIGN PURPOSE <b>Optional</b>
                </span>
                <select value={purpose} onChange={(event) => setPurpose(event.target.value)}>
                  <option>Brand awareness</option>
                  <option>Product launch</option>
                  <option>Drive sales</option>
                  <option>Generate leads</option>
                  <option>Create UGC</option>
                  <option>Store visits</option>
                </select>
              </label>

              <div className="preference-field">
                <span>
                  CATEGORY <b>Multi-select</b>
                </span>
                <div className="compact-chips">
                  {["Fashion", "Beauty", "Lifestyle", "Food", "Tech", "Fitness"].map((item) => (
                    <button
                      type="button"
                      className={categories.includes(item) ? "active" : ""}
                      onClick={() => toggle(item, categories, setCategories)}
                      key={item}
                    >
                      {item}
                      {categories.includes(item) && <Icon name="check" size={10} />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="preference-location-row">
                <label>
                  <span>LOCATION</span>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="Set exact search location"
                    onClick={() => setLocationOpen(true)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setLocationOpen(true);
                      }
                    }}
                  >
                    <Icon name="pin" size={15} />
                    <strong>{locationLabel}</strong>
                    <Icon name="chevron" size={12} />
                  </div>
                </label>
                <label>
                  <span>RADIUS</span>
                  <div>
                    <Icon name="trending" size={15} />
                    <strong>{radius} km</strong>
                  </div>
                </label>
              </div>
              <div className="preference-slider radius-slider">
                <input
                  type="range"
                  min="1"
                  max="100"
                  step="1"
                  value={radius}
                  onChange={(event) => setRadius(Number(event.target.value))}
                  aria-label="Search radius"
                />
                <div>
                  <span>1 km</span>
                  <span>100 km</span>
                </div>
                <div className="ob-radius-chips" role="group" aria-label="Quick radius">
                  {RADIUS_PRESETS.map((km) => (
                    <button
                      type="button"
                      key={km}
                      className={radius === km ? "active" : ""}
                      aria-pressed={radius === km}
                      onClick={() => setRadius(km)}
                    >
                      {km} km
                    </button>
                  ))}
                </div>
              </div>

              <div className="preference-budget">
                <div>
                  <span>
                    BUDGET <b>Optional</b>
                  </span>
                  <strong>₹{budget.toLocaleString("en-IN")}</strong>
                </div>
                <input
                  type="range"
                  min="10000"
                  max="500000"
                  step="10000"
                  value={budget}
                  onChange={(event) => setBudget(Number(event.target.value))}
                  aria-label="Total budget"
                />
                <footer>
                  <span>₹10K</span>
                  <span>₹5L+</span>
                </footer>
              </div>

              <div className="creator-count-row">
                <div>
                  <span>CREATORS NEEDED</span>
                  <small>How many matches do you want?</small>
                </div>
                <div className="count-stepper">
                  <button type="button" onClick={() => setCount(Math.max(1, count - 1))} aria-label="Decrease">
                    −
                  </button>
                  <strong>{count}</strong>
                  <button type="button" onClick={() => setCount(Math.min(50, count + 1))} aria-label="Increase">
                    +
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="advanced-preferences">
              <div className="preference-field">
                <span>
                  PLATFORMS <b>Multi-select</b>
                </span>
                <div className="platform-preference-grid">
                  {[
                    ["Instagram", "instagram"],
                    ["YouTube", "youtube"],
                    ["Facebook", "facebook"],
                  ].map(([item, icon]) => (
                    <button
                      type="button"
                      className={platforms.includes(item) ? "active" : ""}
                      onClick={() => toggle(item, platforms, setPlatforms)}
                      key={item}
                    >
                      <Icon name={icon as IconName} size={17} />
                      {item}
                      {platforms.includes(item) && <Icon name="check" size={10} />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="preference-field">
                <span>
                  CREATOR SIZE <b>Multi-select</b>
                </span>
                <div className="tier-grid">
                  {[
                    ["Nano", "1K–10K"],
                    ["Micro", "10K–100K"],
                    ["Mid-tier", "100K–500K"],
                    ["Macro", "500K+"],
                  ].map(([item, range]) => (
                    <button
                      type="button"
                      className={creatorTypes.includes(item) ? "active" : ""}
                      onClick={() => toggle(item, creatorTypes, setCreatorTypes)}
                      key={item}
                    >
                      <strong>{item}</strong>
                      <small>{range}</small>
                    </button>
                  ))}
                </div>
              </div>

              <label className="preference-field">
                <span>COLLABORATION</span>
                <select
                  value={collaboration}
                  onChange={(event) => setCollaboration(event.target.value)}
                >
                  <option>Paid</option>
                  <option>Barter</option>
                  <option>Product exchange</option>
                  <option>Affiliate commission</option>
                </select>
              </label>

              <div className="preference-field">
                <span>
                  DELIVERABLES <b>Multi-select</b>
                </span>
                <div className="compact-chips">
                  {["Reel", "Story", "Post", "YouTube video", "Shorts", "UGC"].map((item) => (
                    <button
                      type="button"
                      className={deliverables.includes(item) ? "active" : ""}
                      onClick={() => toggle(item, deliverables, setDeliverables)}
                      key={item}
                    >
                      {item}
                      {deliverables.includes(item) && <Icon name="check" size={10} />}
                    </button>
                  ))}
                </div>
              </div>

              <label className="preference-field">
                <span>
                  NOTES <b>Optional</b>
                </span>
                <textarea placeholder="Example: Telugu-speaking creators comfortable with store visits…" />
              </label>
            </div>
          )}

          <div className="preference-summary">
            <Icon name="sparkles" size={15} />
            <p>
              <strong>
                {categories.length || 1} niches · {radius} km · ₹{Math.round(budget / 1000)}K ·{" "}
                {count} creators
              </strong>
              <small>You can refine again on results.</small>
            </p>
          </div>
        </div>

        <footer className="preference-actions">
          <button
            type="button"
            className="smart-defaults"
            onClick={() => onSearch({ niches: [], platforms: [], radiusKm: 25, budget: 50000, count: 5 })}
          >
            Skip · use defaults
          </button>
          <button
            type="button"
            className="apply-preferences"
            onClick={() => onSearch({ niches: categories, platforms, radiusKm: radius, budget, count })}
          >
            Show matches <Icon name="arrow" size={15} />
          </button>
        </footer>
      </div>
    </div>
  );

  return createPortal(
    <>
      {sheet}
      {locationOpen && (
        <PreciseLocationSheet
          current={state.location}
          title="Search from here"
          subtitle="Creators are matched by distance from this exact spot, so a 1–5 km radius stays accurate."
          onSave={(loc) => void setExactLocation(loc)}
          onClose={() => setLocationOpen(false)}
        />
      )}
    </>,
    document.body,
  );
}
