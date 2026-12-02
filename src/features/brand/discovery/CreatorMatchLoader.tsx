import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../../lib/icons";
import { api, type MatchResult } from "../../../lib/api";
import { useOrbitOverlay } from "../../../lib/useOrbitOverlay";
import type { SearchPrefs } from "./CreatorSearchPreferences";

type ScheduleDay = { iso: string; label: string; dayNumber: string; fullLabel: string };
import { useAppStore } from "../../../store/AppStore";
import { RealMatchMap } from "./RealMatchMap";

function formatKm(km: number) {
  if (km < 0.05) return "< 50 m";
  if (km < 1) return `${Math.round((km * 1000) / 10) * 10} m`;
  return `${km < 10 ? km.toFixed(1).replace(/\.0$/, "") : Math.round(km)} km`;
}

function formatReply(minutes: number | null) {
  if (minutes === null) return "—";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h` : `${Math.round(hours / 24)} d`;
}

export function CreatorMatchLoader({
  stage,
  mode,
  scheduledDay,
  radiusKm,
  result,
  error,
  onClose,
  onResults,
  onScanDone,
  prefs,
  scheduleDays = [],
  onSchedule,
}: {
  stage: number;
  mode: "instant" | "schedule";
  scheduledDay: string;
  radiusKm: number;
  result: MatchResult | null;
  error: string;
  onClose: () => void;
  onResults: () => void;
  onScanDone?: () => void;
  prefs?: SearchPrefs | null;
  scheduleDays?: ScheduleDay[];
  onSchedule?: (iso: string) => void;
}) {
  useOrbitOverlay();
  const { state } = useAppStore();
  // Device location first so the scan doesn't restart when results arrive.
  const center = state.location
    ? { lat: state.location.lat, lon: state.location.lon, label: state.location.label }
    : result?.center || null;
  const radius = result?.radiusKm ?? radiusKm;
  const found = result?.creators ?? [];
  const total = result?.total ?? 0;

  // Scan outward from street level: the search ring grows 1 km → 2 km → … → radius
  // while the real map zooms out with it.
  const startKm = Math.min(1, radius);
  const [scanKm, setScanKm] = useState(startKm);
  const [scanning, setScanning] = useState(true);
  const doneRef = useRef(onScanDone);
  doneRef.current = onScanDone;
  const hasCenter = Boolean(center);
  const centerKey = center ? `${center.lat.toFixed(4)},${center.lon.toFixed(4)}` : "";

  useEffect(() => {
    const finish = () => {
      setScanKm(radius);
      setScanning(false);
      doneRef.current?.();
    };
    if (!hasCenter || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    setScanning(true);
    setScanKm(startKm);
    const levels = Math.log2(Math.max(1, radius / startKm));
    const hold = 900; // a moment at ground level (tiles for the zoom-out preload meanwhile)
    const duration = Math.min(7000, Math.max(2400, levels * 950));
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0 - hold) / duration));
      const eased = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      setScanKm(startKm * (radius / startKm) ** eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else finish();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [radius, startKm, hasCenter, centerKey]);

  // Nobody free now: check real availability for the coming days, same area and filters.
  const [dayCounts, setDayCounts] = useState<Record<string, number | null>>({});
  const noMatch = Boolean(result && !error && total === 0);
  const dayKey = scheduleDays.map((d) => d.iso).join(",");
  useEffect(() => {
    if (!noMatch || !prefs || !scheduleDays.length) return;
    let alive = true;
    setDayCounts({});
    scheduleDays.forEach((day) => {
      api
        .matchCreators({
          mode: "schedule",
          date: day.iso,
          radiusKm: prefs.radiusKm,
          budget: prefs.budget,
          count: prefs.count,
          niches: prefs.niches,
          platforms: prefs.platforms,
          lat: center?.lat,
          lon: center?.lon,
        })
        .then((r) => alive && setDayCounts((c) => ({ ...c, [day.iso]: r.total })))
        .catch(() => alive && setDayCounts((c) => ({ ...c, [day.iso]: null })));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noMatch, dayKey, centerKey, prefs]);
  const bestDay = scheduleDays.find((d) => (dayCounts[d.iso] ?? 0) > 0);
  const countsLoaded = scheduleDays.every((d) => d.iso in dayCounts);

  const scanLabel =
    scanKm < 1 ? `${Math.round(scanKm * 1000)} m` : scanning ? `${Math.floor(scanKm)} km` : formatKm(radius);
  const revealed = found.filter(
    (c) => typeof c.lat === "number" && typeof c.lon === "number" && (c.distanceKm ?? 0) <= scanKm,
  );

  const steps = [
    ["Understanding your request", "Reading your brand, audience, location and budget"],
    ["Curating creator profiles", "Scanning verified profiles across your preferred niches"],
    [
      mode === "instant" ? "Checking live availability" : `Checking ${scheduledDay} availability`,
      mode === "instant"
        ? "Confirming creators who can respond right now"
        : "Comparing creator calendars and campaign capacity",
    ],
    ["Ranking your best matches", "Balancing audience fit, engagement, pricing and reliability"],
    [
      "Your matches are ready",
      `${total} ${total === 1 ? "creator fits" : "creators fit"} this request`,
    ],
  ];
  const progress = ((stage + 1) / steps.length) * 100;


  return createPortal(
    <div className="match-loader-layer" role="dialog" aria-modal="true" aria-live="polite">
      <div className={`match-loader-card stage-${stage}`}>
        <header>
          <div>
            <span>ORBITLY MATCHING</span>
            <strong>{mode === "instant" ? "Available now" : `Scheduled · ${scheduledDay}`}</strong>
          </div>
          <button onClick={onClose}>
            <Icon name="close" size={17} />
          </button>
        </header>

        <div className="match-progress">
          <i style={{ width: `${progress}%` }} />
        </div>
        <div className="match-step-count">STEP {Math.min(stage + 1, 5)} OF 5</div>

        {stage < 4 ? (
          <>
            <div className="matching-visual matching-map">
              {center ? (
                <RealMatchMap
                  center={center}
                  radiusKm={scanKm}
                  prefetchKm={radius}
                  pins={revealed
                    .slice(0, 8)
                    .map((creator) => ({
                      id: creator.id,
                      lat: creator.lat!,
                      lon: creator.lon!,
                      node: (
                        <div className="matching-face map-person real-person">
                          <img src={creator.image} alt={creator.name} />
                          <span>
                            <i />
                            <b>{creator.name.split(" ")[0]}</b>
                            <small>{creator.distanceKm !== null ? formatKm(creator.distanceKm) : ""}</small>
                          </span>
                        </div>
                      ),
                    }))}
                >
                  <div className="real-radius-outline" aria-hidden="true" />
                  <div className="you-dot" role="img" aria-label="Your location">
                    <i />
                  </div>
                </RealMatchMap>
              ) : (
                <div className="real-map-missing">
                  <Icon name="pin" size={18} />
                  <strong>Location is off</strong>
                  <small>Allow location so we can measure how far creators are from you.</small>
                </div>
              )}
              <div className="matching-radius-label">
                <span>{scanning ? "SCANNING" : "SEARCH AREA"}</span>
                <strong>{scanLabel}</strong>
                {result && (
                  <em>
                    {revealed.length} found
                  </em>
                )}
              </div>
            </div>
            <div className="matching-copy">
              <h2>{steps[stage][0]}</h2>
              <p>{steps[stage][1]}</p>
            </div>
            <div className="matching-checklist">
              {steps.slice(0, 4).map(([label], index) => (
                <div
                  className={index < stage ? "done" : index === stage ? "working" : ""}
                  key={label}
                >
                  <span>
                    {index < stage ? (
                      <Icon name="check" size={11} />
                    ) : index === stage ? (
                      <i />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <strong>{label}</strong>
                  <small>
                    {index < stage ? "Complete" : index === stage ? "In progress" : "Waiting"}
                  </small>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="matches-ready">
            {error ? (
              <>
                <h2>Matching didn’t finish.</h2>
                <p>{error}</p>
                <button className="view-match-results" onClick={onClose}>
                  Try again
                </button>
              </>
            ) : total === 0 ? (
              <>
                <span className="ready-result-kicker">
                  <Icon name="pin" size={12} /> NO MATCHES {mode === "instant" ? "RIGHT NOW" : `ON ${scheduledDay.toUpperCase()}`}
                </span>
                <h2>
                  {mode === "instant" ? "Nobody’s free right now." : `No one’s free ${scheduledDay}.`}
                </h2>
                <p>
                  No creators within {formatKm(radius)} are available
                  {mode === "instant" ? " for an instant booking" : " that day"}. Schedule for another day instead.
                </p>

                {onSchedule && prefs && scheduleDays.length > 0 && (
                  <section className="match-schedule">
                    <header>
                      <Icon name="calendar" size={14} />
                      <strong>Schedule instead</strong>
                      <small>Creators free within {formatKm(radius)}</small>
                    </header>
                    <div className="match-schedule-days">
                      {scheduleDays.map((day) => {
                        const count = dayCounts[day.iso];
                        const loading = !(day.iso in dayCounts);
                        const none = !loading && !count;
                        return (
                          <button
                            key={day.iso}
                            type="button"
                            className={`${bestDay?.iso === day.iso ? "best" : ""}${none ? " none" : ""}`}
                            disabled={loading || none}
                            onClick={() => onSchedule(day.iso)}
                            aria-label={`${day.fullLabel}: ${loading ? "checking" : count ? `${count} free` : "none free"}`}
                          >
                            <small>{day.label}</small>
                            <strong>{day.dayNumber}</strong>
                            <span>{loading ? "…" : count ? `${count} free` : count === null ? "—" : "None"}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {bestDay ? (
                  <button className="view-match-results" onClick={() => onSchedule?.(bestDay.iso)}>
                    Schedule for {bestDay.label} · {dayCounts[bestDay.iso]} free <Icon name="arrow" size={16} />
                  </button>
                ) : countsLoaded && scheduleDays.length > 0 ? (
                  <p className="match-schedule-empty">
                    {result?.nearestOutsideKm
                      ? `No one in this area for the next ${scheduleDays.length} days. The nearest creator is ${formatKm(result.nearestOutsideKm)} away — widen the radius to include them.`
                      : `No one in this area for the next ${scheduleDays.length} days.`}
                  </p>
                ) : null}
                <button className="refine-results" onClick={onClose}>
                  Refine search
                </button>
              </>
            ) : (
              <>
                <div className="ready-match-stack">
                  {found.slice(0, 3).map((creator, index) => (
                    <div className={`ready-match-card rmc-${index + 1}`} key={creator.id}>
                      <img src={creator.image} alt={creator.name} />
                      <span>{creator.match}%</span>
                    </div>
                  ))}
                  <div className="ready-match-check">
                    <Icon name="check" size={25} />
                  </div>
                </div>
                <span className="ready-result-kicker">
                  <Icon name="sparkles" size={12} /> MATCHING COMPLETE
                </span>
                <h2>
                  {total} {total === 1 ? "creator is" : "creators are"} ready.
                </h2>
                <p>
                  {result?.radiusExpanded
                    ? `No Instant creators inside ${formatKm(radius)}${center?.label ? ` of ${center.label}` : ""}. Showing the nearest Instant-available creators instead.`
                    : `Ranked by niche fit, distance, budget, audience quality and platform, within ${formatKm(radius)}${center?.label ? ` of ${center.label}` : " of you"}.`}
                </p>
                <div className="ready-result-stats">
                  <div>
                    <strong>{result?.topMatch ?? "—"}%</strong>
                    <span>Top match</span>
                  </div>
                  <div>
                    <strong>{result?.verified ?? 0}</strong>
                    <span>Verified</span>
                  </div>
                  <div>
                    <strong>{formatReply(result?.avgReplyMinutes ?? null)}</strong>
                    <span>Avg. reply</span>
                  </div>
                </div>
                <button className="view-match-results" onClick={onResults}>
                  View matched {total === 1 ? "creator" : "creators"} <Icon name="arrow" size={16} />
                </button>
                <button className="refine-results" onClick={onClose}>
                  Refine search
                </button>
              </>
            )}
          </div>
        )}
        {stage < 4 && (
          <small className="matching-disclaimer">
            AI recommendations are estimates. You approve every invitation.
          </small>
        )}
      </div>
    </div>,
    document.body,
  );
}

