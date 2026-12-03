import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { Icon, campaigns, creators, type Creator } from "../shared";
import type { Party } from "./engine";
import { useBookings } from "./store";
import { Sheet } from "./ui";
import * as L from "../location";
import type { Place, SavedPlace } from "../location";

const BRAND_DEFAULT = "Bandra Kurla Complex";

/** Saved places for both sides, with sensible defaults until someone sets theirs. */
export function usePlaces() {
  const { state, update, role, creatorId } = useBookings();
  const brandPlace: SavedPlace = state.places?.brand ?? L.presetPlace(BRAND_DEFAULT);
  const creatorPlace = (id: number): SavedPlace => {
    const saved = state.places?.creators?.[id];
    if (saved) return saved;
    const c = creators.find((x) => x.id === id);
    return L.presetPlace(c?.area ?? "Bandra West");
  };
  const placeFor = (party: Party, id = creatorId) => (party === "brand" ? brandPlace : creatorPlace(id));
  const save = (party: Party, place: SavedPlace, id = creatorId) =>
    update((s) => ({
      ...s,
      places:
        party === "brand"
          ? { ...s.places, brand: place }
          : { ...s.places, creators: { ...s.places?.creators, [id]: place } },
    }));
  return {
    brandPlace,
    creatorPlace,
    placeFor,
    save,
    myPlace: placeFor(role),
    isSet: (party: Party, id = creatorId) => Boolean(party === "brand" ? state.places?.brand : state.places?.creators?.[id]),
    /** km between the brand and a creator's base. */
    creatorKm: (c: Creator) => L.distanceKm(brandPlace, creatorPlace(c.id)),
  };
}

/** On-site campaigns have an area; remote ones return null. */
export const campaignPlace = (c: { area?: string }) => (c.area ? L.presetPlace(c.area) : null);

// ── Map ───────────────────────────────────────────────

type Dot = { lat: number; lng: number; image?: string; label?: string };

/** Real street map (OpenStreetMap tiles) with an exact-scale radius circle. Tap to move the pin. */
export function TileMap({
  center,
  radiusKm,
  accuracy,
  dots = [],
  height = 220,
  onPick,
}: {
  center: { lat: number; lng: number };
  radiusKm: number;
  accuracy?: number | null;
  dots?: Dot[];
  height?: number;
  onPick?: (p: { lat: number; lng: number }) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(360);
  const [zoomShift, setZoomShift] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth || 360);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width || 360));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setZoomShift(0), [radiusKm]);

  const baseZ = L.zoomForRadius(center.lat, radiusKm, Math.min(w, height));
  const z = Math.max(3, Math.min(19, baseZ + zoomShift));
  const c = L.project(center, z);
  const left = c.x - w / 2;
  const top = c.y - height / 2;
  const n = 2 ** z;
  const tiles: { key: string; src: string; x: number; y: number }[] = [];
  for (let tx = Math.floor(left / L.TILE); tx <= Math.floor((left + w) / L.TILE); tx++)
    for (let ty = Math.floor(top / L.TILE); ty <= Math.floor((top + height) / L.TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      tiles.push({ key: `${z}/${tx}/${ty}`, src: `https://tile.openstreetmap.org/${z}/${wx}/${ty}.png`, x: tx * L.TILE - left, y: ty * L.TILE - top });
    }
  const mpp = L.metresPerPixel(center.lat, z);
  const r = (radiusKm * 1000) / mpp;
  const acc = accuracy ? Math.max(6, accuracy / mpp) : 0;

  const pick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onPick) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = left + (e.clientX - box.left);
    const y = top + (e.clientY - box.top);
    const world = L.TILE * n;
    onPick({
      lng: (x / world) * 360 - 180,
      lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / world))) * 180) / Math.PI,
    });
  };

  return (
    <div className={`bk-tilemap ${onPick ? "pickable" : ""}`} ref={ref} style={{ height }} onClick={pick}>
      {tiles.map((t) => (
        <img key={t.key} src={t.src} alt="" draggable={false} style={{ left: t.x, top: t.y }} />
      ))}
      <span className="bk-tm-radius" style={{ width: r * 2, height: r * 2 }} />
      {acc > 0 && <span className="bk-tm-acc" style={{ width: acc * 2, height: acc * 2 }} />}
      {dots.map((d, i) => {
        const p = L.project(d, z);
        const x = p.x - left;
        const y = p.y - top;
        if (x < -20 || y < -20 || x > w + 20 || y > height + 20) return null;
        return (
          <span key={i} className="bk-tm-dot" style={{ left: x, top: y }} title={d.label}>
            {d.image ? <img src={d.image} alt="" /> : <i />}
          </span>
        );
      })}
      <span className="bk-tm-pin" aria-hidden>
        <Icon name="pin" size={18} />
      </span>
      <div className="bk-tm-zoom" onClick={(e) => e.stopPropagation()}>
        <button aria-label="Zoom in" onClick={() => setZoomShift((s) => Math.min(s + 1, 19 - baseZ))}>
          +
        </button>
        <button aria-label="Zoom out" onClick={() => setZoomShift((s) => Math.max(s - 1, 3 - baseZ))}>
          −
        </button>
      </div>
      <a className="bk-tm-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
        © OpenStreetMap
      </a>
    </div>
  );
}

// ── Accuracy badge ────────────────────────────────────

export function AccuracyBadge({ place }: { place: Place }) {
  if (place.source !== "gps" || place.accuracy == null)
    return (
      <span className="bk-acc high">
        <Icon name="pin" size={11} /> Pinned
      </span>
    );
  const lvl = L.accuracyLevel(place.accuracy);
  return (
    <span className={`bk-acc ${lvl}`}>
      <i /> GPS {L.formatAccuracy(place.accuracy)}
    </span>
  );
}

// ── Precise locate hook ───────────────────────────────

export function usePreciseLocate() {
  const [status, setStatus] = useState<"idle" | "locating" | "naming" | "error">("idle");
  const [fix, setFix] = useState<L.Fix | null>(null);
  const [error, setError] = useState("");
  const cancelRef = useRef<() => void>(() => {});
  useEffect(() => () => cancelRef.current(), []);
  const locate = async (): Promise<Place | null> => {
    cancelRef.current();
    setError("");
    setFix(null);
    setStatus("locating");
    const job = L.locatePrecisely(setFix);
    cancelRef.current = job.cancel;
    try {
      const f = await job.promise;
      setStatus("naming");
      const place = await L.reverseGeocode(f);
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

// ── Search hook ───────────────────────────────────────

export function usePlaceSearch(query: string, near?: { lat: number; lng: number; city?: string }) {
  const [remote, setRemote] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const local = useMemo(() => L.searchLocal(query), [query]);
  useEffect(() => {
    setRemote([]);
    setOffline(false);
    if (query.trim().length < 3) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        setRemote(await L.searchPlaces(query.trim(), ctrl.signal, near));
      } catch {
        if (!ctrl.signal.aborted) setOffline(true);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 450);
    return () => {
      ctrl.abort();
      window.clearTimeout(t);
      setLoading(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  const results = [...local, ...remote.filter((r) => !local.some((l) => L.distanceKm(l, r) < 0.3))].slice(0, 7);
  return { results, loading, offline };
}

// ── Location & radius sheet ───────────────────────────

export function LocationSheet({ onClose, party }: { onClose: () => void; party?: Party }) {
  const { role, creatorId, toast } = useBookings();
  const who = party ?? role;
  const places = usePlaces();
  const saved = places.placeFor(who);
  const [draft, setDraft] = useState<Place>(saved);
  const [radius, setRadius] = useState(saved.radiusKm);
  const [query, setQuery] = useState("");
  const gps = usePreciseLocate();
  const search = usePlaceSearch(query, saved);
  const naming = useRef(0);

  const live = gps.status === "locating" && gps.fix ? { ...draft, ...gps.fix, source: "gps" as const } : draft;

  const useGps = async () => {
    const p = await gps.locate();
    if (p) setDraft(p);
  };
  const pickOnMap = async (pt: { lat: number; lng: number }) => {
    const ticket = ++naming.current;
    setDraft((d) => ({ ...d, ...pt, accuracy: null, source: "search", label: "Pinned on map", at: Date.now() }));
    const named = await L.reverseGeocode({ ...pt, accuracy: 0 }, "search");
    if (ticket === naming.current) setDraft({ ...named, accuracy: null, label: named.label || "Pinned on map" });
  };

  const nearby =
    who === "brand"
      ? creators
          .map((c) => ({ id: c.id, name: c.name, image: c.image, place: places.creatorPlace(c.id) }))
          .map((x) => ({ ...x, km: L.distanceKm(live, x.place) }))
      : campaigns
          .map((c) => ({ id: c.title, name: c.title, image: undefined, place: campaignPlace(c) }))
          .filter((x): x is typeof x & { place: SavedPlace } => Boolean(x.place))
          .map((x) => ({ ...x, km: L.distanceKm(live, x.place) }));
  const inRange = nearby.filter((x) => x.km <= radius).sort((a, b) => a.km - b.km);
  const lowAccuracy = live.source === "gps" && L.accuracyLevel(live.accuracy) === "low";

  const save = () => {
    places.save(who, { ...draft, radiusKm: radius }, creatorId);
    toast(`Location saved · ${draft.area || draft.city} · ${radius} km`, "success");
    onClose();
  };

  return (
    <Sheet eyebrow={who === "brand" ? "BRAND · DISCOVERY" : "CREATOR · WORK AREA"} title="Location & radius" onClose={onClose} className="bk-tall bk-loc">
      <TileMap
        center={live}
        radiusKm={radius}
        accuracy={live.source === "gps" ? live.accuracy : null}
        dots={nearby.map((x) => ({ ...x.place, image: x.image, label: x.name }))}
        onPick={pickOnMap}
      />
      <p className="bk-hint center">
        <Icon name="pin" size={11} /> Tap the map to fine-tune the exact spot
      </p>

      <div className="bk-loc-current">
        <span className="bk-loc-icon">
          <Icon name="pin" size={17} />
        </span>
        <p>
          <strong>{gps.status === "locating" ? "Finding you…" : gps.status === "naming" ? "Getting the address…" : live.label || live.area}</strong>
          <small>
            {[live.label.includes(live.area) ? "" : live.area, live.label.includes(live.city) ? "" : live.city].filter(Boolean).join(", ")}
            {" · "}
            {live.lat.toFixed(5)}, {live.lng.toFixed(5)}
          </small>
        </p>
        <AccuracyBadge place={live} />
      </div>

      <button className={`bk-loc-gps ${gps.busy ? "busy" : ""}`} onClick={useGps} disabled={gps.busy}>
        <span>{gps.busy ? <i className="bk-spin" /> : <Icon name="send" size={15} />}</span>
        <p>
          <strong>{gps.busy ? "Locating precisely…" : "Use my precise location"}</strong>
          <small>
            {gps.status === "locating" && gps.fix
              ? `Accuracy ${L.formatAccuracy(gps.fix.accuracy)} — improving, stay still`
              : "High-accuracy GPS · waits for a sharp fix"}
          </small>
        </p>
      </button>
      {gps.error && (
        <small className="bk-error">
          <Icon name="alert" size={11} /> {gps.error}
        </small>
      )}
      {lowAccuracy && gps.status === "idle" && (
        <small className="bk-hint warn">
          <Icon name="alert" size={12} /> Low accuracy — this is Wi-Fi/network location. Turn on GPS, or search / tap your exact spot.
        </small>
      )}

      <label className="bk-label" htmlFor="bk-loc-q">
        OR SEARCH AN ADDRESS, AREA OR LANDMARK
      </label>
      <div className="location-input">
        <Icon name="search" />
        <input id="bk-loc-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Hill Road Bandra, Phoenix Palladium" autoComplete="off" />
        {search.loading && <i className="bk-spin dark" />}
      </div>
      {query.trim() && (
        <div className="bk-loc-results">
          {search.results.map((r) => (
            <button
              key={`${r.lat},${r.lng},${r.label}`}
              onClick={() => {
                setDraft(r);
                setQuery("");
              }}
            >
              <Icon name="pin" size={14} />
              <p>
                <strong>{r.label}</strong>
                <small>
                  {r.area !== r.label ? `${r.area}, ` : ""}
                  {r.city} · {L.formatDistance(L.distanceKm(saved, r))} from saved
                </small>
              </p>
            </button>
          ))}
          {!search.loading && search.results.length === 0 && <p className="bk-small">No matches yet — try a street or landmark name.</p>}
          {search.offline && <p className="bk-small">Offline — showing popular areas only.</p>}
        </div>
      )}

      <div className="bk-loc-radius">
        <div>
          <span>{who === "brand" ? "FIND CREATORS WITHIN" : "I'LL TRAVEL UP TO"}</span>
          <strong>{radius} km</strong>
        </div>
        <input
          type="range"
          min={1}
          max={L.MAX_RADIUS_KM}
          step={1}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
          style={{ "--p": `${((radius - 1) / (L.MAX_RADIUS_KM - 1)) * 100}%` } as React.CSSProperties}
          aria-label="Radius in kilometres"
        />
        <div className="option-pills">
          {L.RADIUS_CHOICES.map((km) => (
            <button key={km} className={radius === km ? "active" : ""} onClick={() => setRadius(km)}>
              {km} km
            </button>
          ))}
        </div>
      </div>

      <label className="bk-label">
        {inRange.length} {who === "brand" ? "CREATORS" : "OPPORTUNITIES"} WITHIN {radius} KM
      </label>
      {inRange.length ? (
        <div className="bk-card flat">
          {inRange.map((x) => (
            <div className="bk-row" key={x.id}>
              <span>
                {x.name}
                <small>
                  {x.place.area}, {x.place.city}
                </small>
              </span>
              <b>{L.formatDistance(x.km)}</b>
            </div>
          ))}
        </div>
      ) : (
        <p className="bk-small">Nobody in this radius yet — widen it or move the pin.</p>
      )}

      <button className="apply-button" onClick={save} disabled={gps.busy}>
        Save location
      </button>
    </Sheet>
  );
}

export function DistanceTag({ km, className = "" }: { km: number; className?: string }) {
  return (
    <span className={`bk-dist ${className}`}>
      <Icon name="pin" size={10} />
      {L.formatDistance(km)}
    </span>
  );
}
