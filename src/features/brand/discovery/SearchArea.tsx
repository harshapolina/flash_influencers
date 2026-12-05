import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Icon } from "../../../lib/icons";
import { locatePrecisely, placeFromFix, type AppLocation, type GpsFix } from "../../../lib/location";
import { AccuracyChip } from "../../bookings/PreciseLocationSheet";
import "./searchArea.css";

const RADIUS_PRESETS = [1, 2, 3, 5, 10, 25];
/** A saved point is trusted as "exact" when it is a fresh GPS fix this good, or a spot the user pinned. */
const EXACT_ACCURACY_M = 60;
const FRESH_MS = 10 * 60 * 1000;

export const isExact = (loc: AppLocation | null) =>
  Boolean(
    loc &&
      (loc.source === "manual" ||
        (loc.source === "gps" && (loc.accuracy ?? Infinity) <= EXACT_ACCURACY_M && Date.now() - loc.updatedAt < FRESH_MS)),
  );

/** The square around the search circle, computed without needing the map to be laid out yet. */
const areaBounds = (lat: number, lon: number, km: number) => L.latLng(lat, lon).toBounds(km * 2000);

const pin = L.divIcon({
  className: "ob-map-pin",
  html: '<span class="ob-map-pin-head"></span><span class="ob-map-pin-tail"></span>',
  iconSize: [30, 42],
  iconAnchor: [15, 30],
});

/**
 * Where creator search is measured from, with the radius drawn on a live map. If the saved point is only
 * approximate (IP / old / coarse GPS) it asks the device for a precise fix on its own.
 */
export function SearchArea({
  location,
  radius,
  onRadius,
  onLocation,
  onChange,
}: {
  location: AppLocation | null;
  radius: number;
  onRadius: (km: number) => void;
  onLocation: (loc: AppLocation) => void;
  onChange: () => void;
}) {
  const [locating, setLocating] = useState<GpsFix | "start" | null>(null);
  const [error, setError] = useState("");
  const cancelRef = useRef<() => void>(() => {});
  const onLocationRef = useRef(onLocation);
  onLocationRef.current = onLocation;

  const locate = () => {
    cancelRef.current();
    setError("");
    setLocating("start");
    const run = locatePrecisely((fix) => setLocating(fix), { targetM: 20, maxWaitMs: 15000 });
    cancelRef.current = run.cancel;
    run.promise
      .then(placeFromFix)
      .then((loc) => onLocationRef.current(loc))
      .catch((e) => {
        if (e?.code !== "cancelled") setError(e instanceof Error ? e.message : "Couldn't get your location");
      })
      .finally(() => setLocating(null));
  };

  // Approximate point on open → go get the exact one.
  useEffect(() => {
    if (!isExact(location)) locate();
    return () => cancelRef.current();
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const live = locating && locating !== "start" ? locating : null;
  const center = live ? { lat: live.lat, lon: live.lon } : location;
  const street = location?.street || location?.label || "";
  const area = [location?.city, location?.region].filter(Boolean).join(", ");

  return (
    <section className="sa">
      <div className="sa-head">
        <span>SEARCH AREA</span>
        <b>
          within <strong>{radius} km</strong>
        </b>
      </div>

      <div className="sa-card">
        {center ? (
          <AreaMap lat={center.lat} lon={center.lon} radiusKm={radius} onTap={onChange} />
        ) : (
          <button type="button" className="sa-map sa-map-empty" onClick={locate}>
            <Icon name="pin" size={18} />
            <span>{locating ? "Finding you…" : "Set your location"}</span>
          </button>
        )}

        <div className="sa-place">
          <span className={`sa-pin ${locating ? "busy" : ""}`}>
            <Icon name="pin" size={15} />
          </span>
          <button type="button" className="sa-text" onClick={onChange} aria-label="Change search location">
            <strong>{locating && !location ? "Getting your exact location…" : street || "Choose a location"}</strong>
            <small>
              {locating
                ? live
                  ? `Improving accuracy · ±${Math.round(live.accuracy)} m`
                  : "Asking your phone's GPS…"
                : area || "Tap to search a street or landmark"}
            </small>
          </button>
          {location && !locating ? <AccuracyChip location={location} /> : null}
        </div>

        <div className="sa-actions">
          <button type="button" onClick={locate} disabled={Boolean(locating)}>
            <Icon name="pin" size={13} />
            {locating ? "Locating…" : "Use my exact location"}
          </button>
          <button type="button" onClick={onChange}>
            <Icon name="search" size={13} />
            Search or drag pin
          </button>
        </div>
        {error ? <p className="sa-error">{error}</p> : null}
      </div>

      <input
        className="sa-range"
        type="range"
        min="1"
        max="100"
        step="1"
        value={radius}
        onChange={(event) => onRadius(Number(event.target.value))}
        aria-label="Search radius in kilometres"
        style={{ "--fill": `${((radius - 1) / 99) * 100}%` } as React.CSSProperties}
      />
      <div className="sa-chips" role="group" aria-label="Quick radius">
        {RADIUS_PRESETS.map((km) => (
          <button type="button" key={km} className={radius === km ? "on" : ""} aria-pressed={radius === km} onClick={() => onRadius(km)}>
            {km} km
          </button>
        ))}
      </div>
    </section>
  );
}

/** Non-interactive preview: pin plus the search circle, zoomed to fit the radius. */
function AreaMap({ lat, lon, radiusKm, onTap }: { lat: number; lon: number; radiusKm: number; onTap: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const circle = useRef<L.Circle | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, {
      zoomControl: false,
      attributionControl: true,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      touchZoom: false,
      boxZoom: false,
      keyboard: false,
      // A static preview: animations leave stale tiles behind inside the sliding sheet.
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
      // Fractional zoom so the radius circle fills the preview instead of dropping a whole level.
      zoomSnap: 0.25,
    }).setView([lat, lon], 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
    marker.current = L.marker([lat, lon], { icon: pin, interactive: false }).addTo(m);
    circle.current = L.circle([lat, lon], {
      radius: radiusKm * 1000,
      color: "#278fc5",
      weight: 1.5,
      fillColor: "#5cbcf0",
      fillOpacity: 0.14,
      interactive: false,
    }).addTo(m);
    m.fitBounds(areaBounds(lat, lon, radiusKm), { padding: [12, 12] });
    map.current = m;
    m.attributionControl.setPrefix(false);
    // The sheet slides in, so the box changes size after mount: re-measure and re-fit whenever it does.
    const refit = () => {
      m.invalidateSize();
      const c = circle.current?.getLatLng();
      if (c) m.fitBounds(areaBounds(c.lat, c.lng, (circle.current?.getRadius() ?? 1000) / 1000), { padding: [12, 12] });
    };
    const ro = new ResizeObserver(refit);
    ro.observe(box.current);
    const t = window.setTimeout(refit, 450);
    return () => {
      window.clearTimeout(t);
      ro.disconnect();
      m.remove();
      map.current = null;
    };
    // Created once; updates below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !circle.current || !marker.current) return;
    marker.current.setLatLng([lat, lon]);
    circle.current.setLatLng([lat, lon]);
    circle.current.setRadius(radiusKm * 1000);
    m.fitBounds(areaBounds(lat, lon, radiusKm), { padding: [12, 12], animate: false });
  }, [lat, lon, radiusKm]);

  return <div ref={box} className="sa-map" role="button" tabIndex={0} aria-label="Map of the search area — tap to change" onClick={onTap} />;
}
