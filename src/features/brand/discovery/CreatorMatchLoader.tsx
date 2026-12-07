import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../../lib/icons";
import { api, type MatchResult, type MatchedCreator } from "../../../lib/api";
import { useOrbitOverlay } from "../../../lib/useOrbitOverlay";
import type { SearchPrefs } from "./CreatorSearchPreferences";

type ScheduleDay = { iso: string; label: string; dayNumber: string; fullLabel: string };
import { useAppStore } from "../../../store/AppStore";
import { RealMatchMap } from "./RealMatchMap";

/** Cap how far the scan/map zooms when Instant expands past the preferred radius. */
const MAX_MAP_EXPAND_KM = 100;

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

function haversineKm(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearingRad(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) {
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const Δλ = ((b.lon - a.lon) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return Math.atan2(y, x);
}

/** Point `distanceKm` from `start` along `bearing` (radians). */
function destinationPoint(
  start: { lat: number; lon: number },
  distanceKm: number,
  bearing: number,
) {
  const R = 6371;
  const δ = distanceKm / R;
  const φ1 = (start.lat * Math.PI) / 180;
  const λ1 = (start.lon * Math.PI) / 180;
  const φ2 = Math.asin(
    Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(bearing),
  );
  const λ2 =
    λ1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(δ) * Math.cos(φ1),
      Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2),
    );
  return {
    lat: (φ2 * 180) / Math.PI,
    lon: (((λ2 * 180) / Math.PI + 540) % 360) - 180,
  };
}

/**
 * Keep person pins on the visible scan map: real lat/lon when inside the ring,
 * otherwise the same bearing clamped to the ring edge so far Instant creators
 * still show as pointers while ranking.
 */
function visiblePinCoords(
  center: { lat: number; lon: number },
  creator: { lat: number; lon: number; distanceKm: number | null },
  scanKm: number,
  index: number,
) {
  const actual =
    typeof creator.distanceKm === "number"
      ? creator.distanceKm
      : haversineKm(center, creator);
  const ringKm = Math.max(0.12, scanKm * 0.82);
  if (actual <= ringKm) {
    return { lat: creator.lat, lon: creator.lon, actualKm: actual };
  }
  const bearing =
    actual > 0.001
      ? bearingRad(center, creator)
      : -Math.PI / 4 + index * 1.15;
  const point = destinationPoint(center, ringKm, bearing);
  return { lat: point.lat, lon: point.lon, actualKm: actual };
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
  onWidenRadius,
  liveMapCreators = [],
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
  /** Rerun the same search with a bigger radius. */
  onWidenRadius?: (radiusKm: number) => void;
  /** Live Instant creators with coords — shown as map icons while match is in flight. */
  liveMapCreators?: MatchedCreator[];
}) {
  useOrbitOverlay();
  const { state } = useAppStore();
  // Device location first so the scan doesn't restart when results arrive.
  const center = state.location
    ? { lat: state.location.lat, lon: state.location.lon, label: state.location.label }
    : result?.center || null;
  const preferredRadius = result?.radiusKm ?? radiusKm;
  const found = result?.creators ?? [];
  const total = result?.total ?? 0;

  // Live match pins once results arrive; until then, Instant-on creators already on the map.
  const mapCreators = useMemo(() => {
    const source = result ? found : liveMapCreators;
    if (!center) {
      return source.filter(
        (c) => typeof c.lat === "number" && typeof c.lon === "number",
      ) as (MatchedCreator & { lat: number; lon: number; distanceKm: number | null })[];
    }
    return source
      .filter((c) => typeof c.lat === "number" && typeof c.lon === "number")
      .map((c) => {
        const distanceKm =
          typeof c.distanceKm === "number"
            ? c.distanceKm
            : Math.round(haversineKm(center, { lat: c.lat!, lon: c.lon! }) * 10) / 10;
        return { ...c, lat: c.lat!, lon: c.lon!, distanceKm };
      });
  }, [result, found, liveMapCreators, center]);

  // Zoom far enough to reveal live pins (including Instant radius-expanded matches).
  const farthestOnMap = mapCreators.reduce((max, c) => {
    if (c.distanceKm === null) return max;
    if (c.distanceKm > MAX_MAP_EXPAND_KM) return max;
    return Math.max(max, c.distanceKm);
  }, 0);
  const radius = Math.max(
    preferredRadius,
    result?.radiusExpanded ? Math.min(MAX_MAP_EXPAND_KM, Math.max(farthestOnMap * 1.15, preferredRadius)) : preferredRadius,
  );

  // Scan outward from street level: the search ring grows while the real map zooms with it.
  // Target can grow if Instant expands to include nearby live creators — extend, don't restart.
  const startKm = Math.min(1, preferredRadius);
  const [scanKm, setScanKm] = useState(startKm);
  const [scanning, setScanning] = useState(true);
  const doneRef = useRef(onScanDone);
  doneRef.current = onScanDone;
  const hasCenter = Boolean(center);
  const centerKey = center ? `${center.lat.toFixed(4)},${center.lon.toFixed(4)}` : "";
  const targetRef = useRef(radius);
  targetRef.current = radius;
  const startedRef = useRef(false);

  useEffect(() => {
    startedRef.current = false;
  }, [centerKey, preferredRadius]);

  useEffect(() => {
    const finish = () => {
      setScanKm(targetRef.current);
      setScanning(false);
      doneRef.current?.();
    };
    if (!hasCenter || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }

    // First run for this search: animate 1km → preferred/expanded target.
    if (!startedRef.current) {
      startedRef.current = true;
      setScanning(true);
      setScanKm(startKm);
      const target = targetRef.current;
      const levels = Math.log2(Math.max(1, target / startKm));
      const hold = 900;
      const duration = Math.min(7000, Math.max(2400, levels * 950));
      const t0 = performance.now();
      let raf = 0;
      const tick = (now: number) => {
        const end = targetRef.current;
        const p = Math.min(1, Math.max(0, (now - t0 - hold) / duration));
        const eased = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
        setScanKm(startKm * (end / startKm) ** eased);
        if (p < 1) raf = requestAnimationFrame(tick);
        else finish();
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }

    // Match came back with a wider Instant radius — jump the ring out to cover live pins.
    setScanKm((current) => Math.max(current, radius));
    setScanning(false);
    doneRef.current?.();
  }, [radius, startKm, hasCenter, centerKey, preferredRadius]);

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
          gender: prefs.gender,
          languages: prefs.languages,
          minFollowers: prefs.minFollowers,
          minEngagement: prefs.minEngagement,
          audienceCity: prefs.audienceCity,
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
  // Offer a bigger radius only when it would actually reach someone (and stays
  // within the app's 100 km search limit): round up to the next 5 km.
  const MAX_SEARCH_KM = 100;
  const nearestKm = result?.nearestOutsideKm ?? null;
  const widenTo =
    nearestKm !== null && nearestKm <= MAX_SEARCH_KM
      ? Math.min(MAX_SEARCH_KM, Math.max(5, Math.ceil(nearestKm / 5) * 5))
      : null;
  const countsLoaded = scheduleDays.every((d) => d.iso in dayCounts);

  const scanLabel =
    scanKm < 1 ? `${Math.round(scanKm * 1000)} m` : scanning ? `${Math.floor(scanKm)} km` : formatKm(preferredRadius);
  // Show live people pointers while searching/ranking — nearby at real coords,
  // farther Instant matches as directional pins on the scan ring.
  const revealGateKm = Math.min(2.5, preferredRadius * 0.15);
  const revealed = mapCreators.filter((c) => {
    const distance = c.distanceKm ?? 0;
    if (distance <= scanKm) return true;
    if (scanKm < revealGateKm) return false;
    // After the ring opens a bit, keep Instant/live faces on the map for ranking.
    return Boolean(result) || stage >= 2;
  });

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
                  pins={revealed.slice(0, 8).map((creator, index) => {
                    const pin = visiblePinCoords(center, creator, scanKm, index);
                    return {
                      id: creator.id,
                      lat: pin.lat,
                      lon: pin.lon,
                      node: (
                        <div className="matching-face map-person real-person">
                          <img src={creator.image} alt={creator.name} />
                          <span>
                            <i />
                            <b>{creator.name.split(" ")[0]}</b>
                            <small>{pin.actualKm !== null ? formatKm(pin.actualKm) : ""}</small>
                          </span>
                        </div>
                      ),
                    };
                  })}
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
          <div className={`matches-ready${!error && total > 0 ? " has-results" : ""}`}>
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
                  {mode === "instant" ? " for an instant booking" : " that day"}.{" "}
                  {widenTo ? "Widen your search or schedule for another day." : "Schedule for another day instead."}
                </p>

                {onWidenRadius && widenTo && nearestKm !== null && (
                  <section className="match-widen">
                    <span className="match-widen-icon" aria-hidden="true">
                      <Icon name="pin" size={16} />
                    </span>
                    <div>
                      <strong>Increase radius</strong>
                      <small>
                        The nearest available creator is {formatKm(nearestKm)} away.
                      </small>
                    </div>
                    <button type="button" onClick={() => onWidenRadius(widenTo)}>
                      Search {widenTo} km
                    </button>
                  </section>
                )}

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
                    {widenTo
                      ? `No one in this area for the next ${scheduleDays.length} days. Increase the radius to include the nearest creator.`
                      : nearestKm
                        ? `No one in this area for the next ${scheduleDays.length} days. The nearest available creator is ${formatKm(nearestKm)} away, beyond the ${MAX_SEARCH_KM} km search limit.`
                        : `No one in this area for the next ${scheduleDays.length} days.`}
                  </p>
                ) : null}
                <button className="refine-results" onClick={onClose}>
                  Refine search
                </button>
              </>
            ) : (
              <div className="mr">
                <div className="mr-hero">
                  <span className="mr-badge" aria-hidden="true">
                    <Icon name="check" size={22} />
                  </span>
                  <span className="mr-kicker">
                    <Icon name="sparkles" size={12} /> Matching complete
                  </span>
                  <h2>
                    {total} {total === 1 ? "creator is" : "creators are"} ready
                  </h2>
                  <p>
                    {result?.radiusExpanded
                      ? `No Instant creators inside ${formatKm(radius)}${center?.label ? ` of ${center.label}` : ""}. Showing the nearest Instant-available creators instead.`
                      : `Ranked by niche fit, distance, budget, audience quality and platform, within ${formatKm(radius)}${center?.label ? ` of ${center.label}` : " of you"}.`}
                  </p>
                </div>

                <div className="mr-list" aria-label="Top matches">
                  <div className="mr-list-head">
                    <span>Top {Math.min(total, 3) === 1 ? "match" : "matches"}</span>
                    {total > 3 && <small>+{total - 3} more</small>}
                  </div>
                  {found.slice(0, 3).map((creator, index) => (
                    <div className="mr-row" key={creator.id} style={{ animationDelay: `${index * 70}ms` }}>
                      <img src={creator.image} alt="" />
                      <span className="mr-row-text">
                        <strong>
                          {creator.name}
                          {creator.verified && (
                            <span className="mr-verified" aria-label="Verified">
                              <Icon name="check" size={9} />
                            </span>
                          )}
                        </strong>
                        <small>
                          {[creator.niche, creator.distanceKm != null ? `${formatKm(creator.distanceKm)} away` : creator.city]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </span>
                      <span className="mr-score">{creator.match}%</span>
                    </div>
                  ))}
                </div>

                <div className="mr-stats">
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

                <div className="mr-actions">
                  <button className="mr-primary" onClick={onResults}>
                    View {total === 1 ? "matched creator" : `${total} matched creators`} <Icon name="arrow" size={16} />
                  </button>
                  <button className="mr-secondary" onClick={onClose}>
                    Refine search
                  </button>
                </div>
              </div>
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

