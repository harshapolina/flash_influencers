import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type PlaceResult } from "../../lib/api";
import { Icon } from "../../lib/icons";
import {
  accuracyLevel,
  distanceKm,
  formatAccuracy,
  formatDistance,
  locatePrecisely,
  placeFromFix,
  streetLine,
  type AppLocation,
  type GpsFix,
} from "../../lib/location";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import { MapPin } from "./MapPin";
import "./bookings.css";

/** Live GPS: keeps refining until the fix is sharp, exposes progress for the UI. */
export function usePreciseGps() {
  const [status, setStatus] = useState<"idle" | "locating" | "naming" | "error">("idle");
  const [fix, setFix] = useState<GpsFix | null>(null);
  const [error, setError] = useState("");
  const cancelRef = useRef<() => void>(() => {});
  useEffect(() => () => cancelRef.current(), []);
  const locate = async (): Promise<AppLocation | null> => {
    cancelRef.current();
    setError("");
    setFix(null);
    setStatus("locating");
    const job = locatePrecisely(setFix);
    cancelRef.current = job.cancel;
    try {
      const f = await job.promise;
      setStatus("naming");
      const place = await placeFromFix(f);
      setStatus("idle");
      return place;
    } catch (e) {
      if (e instanceof Error && e.message === "cancelled") return null;
      setError(e instanceof Error ? e.message : "Couldn't get your location.");
      setStatus("error");
      return null;
    }
  };
  return { status, fix, error, locate, busy: status === "locating" || status === "naming" };
}

/** Debounced address / landmark search through the API's /places proxy. */
export function usePlaceSearch(query: string) {
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setResults([]);
    setError("");
    if (query.trim().length < 3) return;
    let live = true;
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const { places } = await api.searchPlaces(query.trim());
        if (live) setResults(places.slice(0, 6));
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : "Search is unavailable");
      } finally {
        if (live) setLoading(false);
      }
    }, 450);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [query]);
  return { results, loading, error };
}

export const placeToLocation = (p: PlaceResult): AppLocation => ({
  label: [p.city, p.region || p.country].filter(Boolean).join(", ") || p.label,
  city: p.city || p.label.split(",")[0]?.trim() || "",
  region: p.region,
  country: p.country,
  lat: p.lat,
  lon: p.lon,
  source: "manual",
  updatedAt: Date.now(),
  street: streetLine(p.label),
});

export function AccuracyChip({ location }: { location: Pick<AppLocation, "source" | "accuracy"> }) {
  if (location.source === "ip" || location.source === "cached")
    return (
      <span className="ob-acc low" title="Based on your internet connection — can be several km off">
        <i /> Approximate
      </span>
    );
  if (location.source !== "gps" || location.accuracy == null)
    return (
      <span className="ob-acc high">
        <Icon name="pin" size={11} /> Pinned
      </span>
    );
  return (
    <span className={`ob-acc ${accuracyLevel(location.accuracy)}`}>
      <i /> GPS {formatAccuracy(location.accuracy)}
    </span>
  );
}

/** Full-screen sheet to set an exact location: precise GPS, or search a street / landmark. */
export function PreciseLocationSheet({
  current,
  title = "Your exact location",
  subtitle = "Brands and creators nearby are matched by distance from this spot.",
  onSave,
  onClose,
}: {
  current: AppLocation | null;
  title?: string;
  subtitle?: string;
  onSave: (location: AppLocation) => void;
  onClose: () => void;
}) {
  useOrbitOverlay();
  const [draft, setDraft] = useState<AppLocation | null>(current);
  const [query, setQuery] = useState("");
  const gps = usePreciseGps();
  const search = usePlaceSearch(query);
  const low = draft?.source === "gps" && accuracyLevel(draft.accuracy) === "low";
  const [naming, setNaming] = useState(false);
  const nameSeq = useRef(0);

  /** Pin dragged on the map: take the exact point at once, then fill in the street name. */
  const pinMoved = async (point: { lat: number; lon: number }) => {
    const seq = ++nameSeq.current;
    setDraft((d) => ({
      label: d?.label || "Pinned on map",
      city: d?.city || "",
      region: d?.region || "",
      country: d?.country || "",
      street: "Pinned on map",
      lat: point.lat,
      lon: point.lon,
      source: "manual",
      updatedAt: Date.now(),
    }));
    setNaming(true);
    try {
      const { place } = await api.reversePlace(point.lat, point.lon);
      if (seq !== nameSeq.current) return;
      setDraft({ ...placeToLocation({ ...place, lat: point.lat, lon: point.lon }), lat: point.lat, lon: point.lon });
    } catch {
      /* keep the raw point */
    } finally {
      if (seq === nameSeq.current) setNaming(false);
    }
  };

  return createPortal(
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet ob-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span className="ob-eyebrow">LOCATION</span>
            <h2>{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <p className="ob-sub">{subtitle}</p>

        <div className="ob-place">
          <span className="ob-place-icon">
            <Icon name="pin" size={17} />
          </span>
          <p>
            <strong>
              {gps.status === "locating"
                ? "Finding you…"
                : gps.status === "naming"
                  ? "Getting the address…"
                  : naming
                    ? "Getting the address…"
                    : draft
                      ? draft.street || draft.label
                    : "No location set"}
            </strong>
            <small>
              {draft
                ? `${draft.street ? `${draft.label} · ` : ""}${draft.lat.toFixed(5)}, ${draft.lon.toFixed(5)}`
                : "Use GPS or search below"}
            </small>
          </p>
          {draft && <AccuracyChip location={draft} />}
        </div>

        {draft && !gps.busy && (
          <MapPin lat={draft.lat} lon={draft.lon} accuracy={draft.source === "gps" ? draft.accuracy : undefined} onMove={pinMoved} />
        )}

        <button
          type="button"
          className={`ob-gps ${gps.busy ? "busy" : ""}`}
          disabled={gps.busy}
          onClick={async () => {
            const place = await gps.locate();
            if (place) setDraft(place);
          }}
        >
          <span>{gps.busy ? <i className="ob-spin" /> : <Icon name="pin" size={16} />}</span>
          <p>
            <strong>{gps.busy ? "Locating precisely…" : "Use my precise location"}</strong>
            <small>
              {gps.status === "locating" && gps.fix
                ? `Accuracy ${formatAccuracy(gps.fix.accuracy)} — improving, stay still`
                : "High-accuracy GPS · waits for a sharp fix"}
            </small>
          </p>
        </button>
        {gps.error && <p className="booking-error">{gps.error}</p>}
        {low && gps.status === "idle" && (
          <p className="ob-warn">
            <Icon name="shield" size={12} /> Low accuracy — this looks like Wi-Fi/network location. Turn on GPS or search your
            exact address.
          </p>
        )}

        <label className="ob-label" htmlFor="ob-place-q">
          OR SEARCH A STREET, AREA OR LANDMARK
        </label>
        <div className="ob-search">
          <Icon name="search" size={16} />
          <input
            id="ob-place-q"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Hill Road Bandra, Phoenix Palladium"
            autoComplete="off"
          />
          {search.loading && <i className="ob-spin dark" />}
        </div>
        {query.trim().length >= 3 && (
          <div className="ob-results">
            {search.results.map((p) => (
              <button
                type="button"
                key={`${p.id}-${p.lat}`}
                onClick={() => {
                  setDraft(placeToLocation(p));
                  setQuery("");
                }}
              >
                <Icon name="pin" size={14} />
                <p>
                  <strong>{streetLine(p.label)}</strong>
                  <small>
                    {[p.city, p.region].filter(Boolean).join(", ")}
                    {current ? ` · ${formatDistance(distanceKm(current, p))} from current` : ""}
                  </small>
                </p>
              </button>
            ))}
            {!search.loading && !search.results.length && (
              <p className="ob-small">{search.error || "No matches yet — try a street or landmark name."}</p>
            )}
          </div>
        )}

        <button
          className="apply-button"
          type="button"
          disabled={!draft || gps.busy}
          onClick={() => {
            if (!draft) return;
            onSave({ ...draft, updatedAt: Date.now() });
            onClose();
          }}
        >
          Save location
        </button>
      </div>
    </div>,
    document.body,
  );
}
