import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../../lib/icons";
import { istScheduleOptions } from "../../../lib/istDate";
import type { AppLocation } from "../../../lib/location";
import { useAppStore } from "../../../store/AppStore";
import type { BookingDeliverable, BookingReference, ContentPlan, DeliverableType, IconName, PaymentType } from "../../../types";
import { PreciseLocationSheet } from "../../bookings/PreciseLocationSheet";
import { DeliverablePicker, DurationPicker, PaymentTypePicker, ReferencesField } from "../../bookings/BriefFields";
import { deliverableSummary, hasSocialDeliverable } from "../../bookings/deliverables";
import { loadDraft, loadSavedSpots, saveDraft, spotName, type BookingDraft } from "../../bookings/bookingDraft";
import { SearchArea } from "./SearchArea";
import "../../bookings/bookings.css";

const POST_PLANS: { id: ContentPlan; title: string; note: string; icon: IconName }[] = [
  { id: "creator", title: "Their page", note: "Posted as a collab", icon: "instagram" },
  { id: "brand", title: "Your page", note: "Edited video for you", icon: "briefcase" },
  { id: "raw", title: "Raw clips", note: "You edit it", icon: "camera" },
];

function sheetHeight() {
  return Math.min(window.innerHeight - 10, Math.round(window.innerHeight * 0.92));
}

/** Everything the Find Creators form collects; matching uses the creator preferences, booking uses the rest. */
export type SearchPrefs = BookingDraft;

const NICHES = ["Fashion", "Beauty", "Lifestyle", "Food", "Tech", "Fitness", "Travel", "Finance"];
const LANGUAGES = ["English", "Hindi", "Telugu", "Tamil", "Kannada", "Malayalam", "Marathi", "Bengali", "Gujarati"];
const FOLLOWER_STEPS: [number, string][] = [[0, "Any"], [1000, "1K+"], [10000, "10K+"], [50000, "50K+"], [100000, "100K+"], [500000, "500K+"]];
const ENGAGEMENT_STEPS: [number, string][] = [[0, "Any"], [2, "2%+"], [4, "4%+"], [6, "6%+"]];
const TIME_CHOICES = ["10:00", "12:00", "15:00", "17:30"];
const REQUIREMENT_CHIPS = ["Face on camera", "Product provided", "Trending audio", "Bring 2 outfits", "Voice-over"];
const PLATFORMS: [string, IconName][] = [["Instagram", "instagram"], ["YouTube", "youtube"], ["Facebook", "facebook"]];

const timeLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const samePlace = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.abs(a.lat - b.lat) < 0.0005 && Math.abs(a.lon - b.lon) < 0.0005;

/** Brand onboarding answers → sensible starting values. */
function fromBrandProfile(answers: Record<string, string[]>): Partial<BookingDraft> {
  const pick = (key: string) => answers[key] || [];
  const want: [RegExp, DeliverableType][] = [
    [/reel/i, "collab_reel"],
    [/stor/i, "story"],
    [/youtube/i, "brand_video"],
    [/ugc/i, "content_creation"],
    [/review/i, "product_review"],
    [/store|visit/i, "business_visit"],
  ];
  const deliverables = want
    .filter(([re]) => pick("Campaign Requirements").some((r) => re.test(r)))
    .map(([, type]) => ({ type, qty: 1 }));
  const size = pick("Creator Type Preferences")[0] || "";
  const minFollowers = /nano/i.test(size) ? 1000 : /micro/i.test(size) ? 10000 : /mid/i.test(size) ? 100000 : /macro/i.test(size) ? 500000 : undefined;
  return {
    ...(deliverables.length ? { deliverables } : {}),
    niches: pick("Influencer Categories").map((n) => (n === "Technology" ? "Tech" : n)).filter((n) => NICHES.includes(n)),
    languages: pick("Preferred Languages").filter((l) => LANGUAGES.includes(l)),
    audienceCity: pick("Target Locations")[0],
    minFollowers,
  };
}

function initialDraft(answers: Record<string, string[]>, scheduledIso: string): BookingDraft {
  const base: BookingDraft = {
    deliverables: [{ type: "collab_reel", qty: 1 }],
    count: 3,
    remote: false,
    date: scheduledIso,
    time: "12:00",
    durationMins: 60,
    budget: 30000,
    paymentType: "paid",
    barterDetails: "",
    brief: "",
    references: [],
    niches: [],
    platforms: ["Instagram"],
    radiusKm: 25,
    languages: [],
  };
  const last = loadDraft();
  // A returning brand gets what they used last time; a new one gets their onboarding answers.
  const start = last ? { ...base, ...last, brief: "", references: [] } : { ...base, ...fromBrandProfile(answers) };
  return { ...start, date: scheduledIso || start.date || base.date, time: start.time || base.time };
}

/** The brand's single booking form: what, where & when, budget, extras, and (folded away) creator preferences. */
export function CreatorSearchPreferences({
  mode,
  scheduledDay,
  scheduledIso = "",
  onClose,
  onSearch,
}: {
  mode: "instant" | "schedule";
  scheduledDay: string;
  scheduledIso?: string;
  onClose: () => void;
  onSearch: (prefs: SearchPrefs) => void;
}) {
  const { state, setExactLocation } = useAppStore();
  const answers = (state.user?.profile?.answers || {}) as Record<string, string[]>;
  const [d, setD] = useState<BookingDraft>(() => initialDraft(answers, scheduledIso));
  const set = <K extends keyof BookingDraft>(key: K, value: BookingDraft[K]) => setD((prev) => ({ ...prev, [key]: value }));
  const [locationOpen, setLocationOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tried, setTried] = useState(false);
  const savedSpots = useMemo(() => {
    const own = (state.user?.profile as { location?: Partial<AppLocation> } | undefined)?.location;
    const list = loadSavedSpots();
    if (own && typeof own.lat === "number" && typeof own.lon === "number" && !list.some((s) => samePlace(s, { lat: own.lat!, lon: own.lon! })))
      list.push({
        label: own.label || own.city || "Business address",
        city: own.city || "",
        region: own.region || "",
        country: own.country || "",
        lat: own.lat,
        lon: own.lon,
        source: "manual",
        updatedAt: Date.now(),
        street: own.street,
      });
    return list.slice(0, 4);
  }, [state.user]);
  const dayOptions = useMemo(() => istScheduleOptions(8).slice(1), []);
  const social = hasSocialDeliverable(d.deliverables);

  // ── bottom-sheet drag (same as before) ──
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startY: number; startTranslate: number } | null>(null);
  const translateRef = useRef(0);
  const setTranslate = (next: number) => {
    const value = Math.max(0, next);
    translateRef.current = value;
    if (sheetRef.current) sheetRef.current.style.transform = value ? `translate3d(0, ${value}px, 0)` : "";
  };
  const onHandlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY, startTranslate: translateRef.current };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onHandlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setTranslate(drag.startTranslate + Math.max(0, event.clientY - drag.startY));
  };
  const onHandlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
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

  const toggle = (key: "niches" | "languages" | "platforms", value: string) =>
    setD((prev) => ({ ...prev, [key]: prev[key].includes(value) ? prev[key].filter((v) => v !== value) : [...prev[key], value] }));
  const addChip = (chip: string) =>
    set("brief", d.brief.toLowerCase().includes(chip.toLowerCase()) ? d.brief : d.brief.trim() ? `${d.brief.trim()}\n• ${chip}` : `• ${chip}`);

  const prefCount =
    (d.niches.length ? 1 : 0) +
    (d.gender ? 1 : 0) +
    (d.languages.length ? 1 : 0) +
    (social && d.platforms.length ? 1 : 0) +
    (social && d.minFollowers ? 1 : 0) +
    (social && d.minEngagement ? 1 : 0) +
    (social && d.audienceCity?.trim() ? 1 : 0);

  const problem = !d.deliverables.length
    ? "Pick what you need"
    : d.paymentType !== "barter" && !(d.budget > 0)
      ? "Enter your budget"
      : d.paymentType !== "paid" && !d.barterDetails.trim()
        ? "Say what you're offering in barter"
        : !state.location
          ? "Set the shoot spot"
          : "";

  const submit = () => {
    setTried(true);
    if (problem) return;
    const draft: BookingDraft = {
      ...d,
      spot: d.remote ? null : state.location,
      date: mode === "instant" ? undefined : d.date,
      time: mode === "instant" ? undefined : d.time,
      platforms: social ? d.platforms : [],
      minFollowers: social ? d.minFollowers : undefined,
      minEngagement: social ? d.minEngagement : undefined,
      audienceCity: (social && d.audienceCity?.trim()) || undefined,
      barterDetails: d.paymentType === "paid" ? "" : d.barterDetails.trim(),
      budget: d.paymentType === "barter" ? 0 : d.budget,
    };
    saveDraft(draft);
    onSearch(draft);
  };

  // Saved spots are only worth a row when one of them isn't the place already shown on the map.
  const otherSpots = savedSpots.some((sp) => !(state.location && samePlace(state.location, sp)));

  let step = 0;
  const section = (title: string, hint: string | null, children: ReactNode) => {
    step += 1;
    return (
      <section className="bk2-sec">
        <div className="bk2-sec-head">
          <i>{step}</i>
          <div>
            <h3>{title}</h3>
            {hint ? <small>{hint}</small> : null}
          </div>
        </div>
        {children}
      </section>
    );
  };

  const sheet = (
    <div
      className="preference-layer"
      role="dialog"
      aria-modal="true"
      aria-label="Find creators"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={`preference-sheet fc-sheet${dragging ? " is-dragging" : ""}`} ref={sheetRef}>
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
            <span>{mode === "instant" ? "INSTANT · AVAILABLE NOW" : `SCHEDULED · ${scheduledDay.toUpperCase()}`}</span>
            <h2>Book creators</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={17} />
          </button>
        </header>

        <div className="preference-scroll fc-scroll">
          {section(
            "What do you need?",
            null,
            <>
              <DeliverablePicker compact value={d.deliverables} onChange={(v: BookingDeliverable[]) => set("deliverables", v)} />
              <div className="fc-count">
                <div>
                  <strong>Creators</strong>
                </div>
                <div className="bf-qty">
                  <button type="button" aria-label="Fewer creators" onClick={() => set("count", Math.max(1, d.count - 1))}>
                    −
                  </button>
                  <b>{d.count}</b>
                  <button type="button" aria-label="More creators" onClick={() => set("count", Math.min(50, d.count + 1))}>
                    +
                  </button>
                </div>
              </div>
              {social && (
                <div className="bk2-field fc-gap">
                  <span>POSTED ON</span>
                  <div className="fc-seg" role="radiogroup" aria-label="Where the content is posted">
                    {POST_PLANS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={(d.contentPlan || "creator") === p.id}
                        title={p.note}
                        className={(d.contentPlan || "creator") === p.id ? "on" : ""}
                        onClick={() => set("contentPlan", p.id)}
                      >
                        <Icon name={p.icon} size={14} />
                        {p.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>,
          )}

          {section(
            mode === "instant" ? "Where?" : "Where & when",
            null,
            <>
              <div className="fc-seg" role="radiogroup" aria-label="Shoot format">
                <button type="button" role="radio" aria-checked={!d.remote} className={!d.remote ? "on" : ""} onClick={() => set("remote", false)}>
                  <Icon name="pin" size={14} /> They come to you
                </button>
                <button type="button" role="radio" aria-checked={d.remote} className={d.remote ? "on" : ""} onClick={() => set("remote", true)}>
                  <Icon name="briefcase" size={14} /> Remote
                </button>
              </div>
              <div className="bk2-field fc-gap">
                {otherSpots && <span>{d.remote ? "FIND CREATORS NEAR" : "SAVED SPOTS"}</span>}
                {otherSpots && (
                  <div className="bk2-chips small fc-saved">
                    {savedSpots.map((s) => (
                      <button
                        type="button"
                        key={`${s.lat},${s.lon}`}
                        className={state.location && samePlace(state.location, s) ? "on" : ""}
                        onClick={() => void setExactLocation({ ...s, updatedAt: Date.now() })}
                      >
                        <Icon name="bookmark" size={11} /> {spotName(s)}
                      </button>
                    ))}
                  </div>
                )}
                <SearchArea
                  location={state.location}
                  radius={d.radiusKm}
                  onRadius={(km) => set("radiusKm", km)}
                  onLocation={(loc) => void setExactLocation(loc)}
                  onChange={() => setLocationOpen(true)}
                />
              </div>
              {mode === "schedule" && (
                <>
                  <div className="bk2-field fc-gap">
                    <span>DATE</span>
                    <div className="bk2-chips">
                      {dayOptions.map((o) => (
                        <button type="button" key={o.iso} className={d.date === o.iso ? "on" : ""} onClick={() => set("date", o.iso)}>
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="bk2-field">
                    <span>TIME</span>
                    <div className="bk2-chips">
                      {TIME_CHOICES.map((t) => (
                        <button type="button" key={t} className={d.time === t ? "on" : ""} onClick={() => set("time", t)}>
                          {timeLabel(t)}
                        </button>
                      ))}
                      <label className={`bk2-time-custom${d.time && !TIME_CHOICES.includes(d.time) ? " on" : ""}`}>
                        Other
                        <input
                          type="time"
                          value={d.time && !TIME_CHOICES.includes(d.time) ? d.time : ""}
                          onChange={(e) => e.target.value && set("time", e.target.value)}
                          aria-label="Pick another time"
                        />
                      </label>
                    </div>
                  </div>
                </>
              )}
              <div className="bk2-field">
                <span>HOW LONG</span>
                <DurationPicker value={d.durationMins} onChange={(m) => set("durationMins", m)} />
              </div>
            </>,
          )}

          {section(
            "Budget",
            null,
            <>
              <PaymentTypePicker
                value={d.paymentType}
                onChange={(p: PaymentType) => set("paymentType", p)}
                barter={d.barterDetails}
                onBarter={(t) => set("barterDetails", t)}
              />
              {d.paymentType !== "barter" && (
                <label className="bf-input bf-money">
                  <span>{d.count > 1 ? `Total for ${d.count} creators` : "Total"}</span>
                  <input
                    inputMode="numeric"
                    value={d.budget ? d.budget.toLocaleString("en-IN") : ""}
                    onChange={(e) => set("budget", Math.min(10_000_000, Number(e.target.value.replace(/\D/g, "")) || 0))}
                    placeholder="30,000"
                  />
                </label>
              )}
              {d.paymentType !== "barter" && d.budget > 0 && d.count > 1 && (
                <p className="fc-note">≈ ₹{Math.round(d.budget / d.count).toLocaleString("en-IN")} per creator</p>
              )}
            </>,
          )}

          <details className="bk2-sec bf-collapse fc-more">
            <summary>
              <i aria-hidden="true">
                <Icon name="plus" size={13} />
              </i>
              <div>
                <h3>Add a note</h3>
                <small>{d.brief.trim() || d.references.length ? "Added · tap to edit" : "Optional"}</small>
              </div>
              <Icon name="chevron" size={14} />
            </summary>
              <textarea
                className="bk2-textarea"
                maxLength={800}
                value={d.brief}
                onChange={(e) => set("brief", e.target.value)}
                placeholder="Describe the idea, the product, the vibe…"
              />
              <div className="bk2-chips small">
                {REQUIREMENT_CHIPS.map((c) => (
                  <button type="button" key={c} onClick={() => addChip(c)}>
                    + {c}
                  </button>
                ))}
              </div>
              <div className="bk2-field fc-gap">
                <span>REFERENCES</span>
                <ReferencesField value={d.references} onChange={(r: BookingReference[]) => set("references", r)} />
              </div>
          </details>

          <details className="bk2-sec bf-collapse fc-more">
            <summary>
              <i aria-hidden="true">
                <Icon name="plus" size={13} />
              </i>
              <div>
                <h3>Creator preferences</h3>
                <small>{prefCount ? `${prefCount} set` : "Optional"}</small>
              </div>
              <Icon name="chevron" size={14} />
            </summary>
            <div className="bk2-field">
              <span>NICHE</span>
              <div className="bk2-chips">
                {NICHES.map((n) => (
                  <button type="button" key={n} className={d.niches.includes(n) ? "on" : ""} onClick={() => toggle("niches", n)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="bk2-field">
              <span>GENDER</span>
              <div className="bk2-chips">
                {([[undefined, "Any"], ["female", "Female"], ["male", "Male"]] as const).map(([g, label]) => (
                  <button type="button" key={label} className={d.gender === g ? "on" : ""} onClick={() => set("gender", g)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="bk2-field">
              <span>LANGUAGE</span>
              <div className="bk2-chips">
                {LANGUAGES.map((l) => (
                  <button type="button" key={l} className={d.languages.includes(l) ? "on" : ""} onClick={() => toggle("languages", l)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {social && (
              <>
                <div className="bk2-field">
                  <span>PLATFORM</span>
                  <div className="bk2-chips">
                    {PLATFORMS.map(([p, icon]) => (
                      <button type="button" key={p} className={d.platforms.includes(p) ? "on" : ""} onClick={() => toggle("platforms", p)}>
                        <Icon name={icon} size={12} /> {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="bk2-field">
                  <span>MINIMUM FOLLOWERS</span>
                  <div className="bk2-chips">
                    {FOLLOWER_STEPS.map(([n, label]) => (
                      <button type="button" key={n} className={(d.minFollowers || 0) === n ? "on" : ""} onClick={() => set("minFollowers", n || undefined)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="bk2-field">
                  <span>MINIMUM ENGAGEMENT</span>
                  <div className="bk2-chips">
                    {ENGAGEMENT_STEPS.map(([n, label]) => (
                      <button type="button" key={n} className={(d.minEngagement || 0) === n ? "on" : ""} onClick={() => set("minEngagement", n || undefined)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="bf-input bk2-field">
                  <span>Audience location</span>
                  <input value={d.audienceCity || ""} maxLength={60} onChange={(e) => set("audienceCity", e.target.value)} placeholder="e.g. Hyderabad" />
                </label>
              </>
            )}
          </details>
        </div>

        <footer className="preference-actions fc-actions">
          <p>
            {tried && problem ? (
              <b className="fc-problem">{problem}</b>
            ) : (
              <>
                <strong>{d.deliverables.length ? deliverableSummary(d.deliverables) : "Nothing picked yet"}</strong>
                <small>
                  {d.count} creator{d.count > 1 ? "s" : ""} · {d.remote ? "Remote" : `${d.radiusKm} km`} ·{" "}
                  {d.paymentType === "barter" ? "Barter" : `₹${Math.round(d.budget / 1000)}K`}
                </small>
              </>
            )}
          </p>
          <button type="button" className="apply-preferences" onClick={submit}>
            Find Creators <Icon name="arrow" size={15} />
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
          title={d.remote ? "Search from here" : "Where's the shoot?"}
          subtitle="Creators are matched by distance from this exact spot, so a 1–5 km radius stays accurate."
          onSave={(loc) => void setExactLocation(loc)}
          onClose={() => setLocationOpen(false)}
        />
      )}
    </>,
    document.body,
  );
}
