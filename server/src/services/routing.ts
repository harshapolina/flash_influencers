/**
 * Road routing from the OpenStreetMap-based OSRM router: a full route between two points, and
 * many-to-one travel times (who can get to the brand fastest) in a single request.
 * Set OSRM_URL to a self-hosted router for production; the public demo server is rate-limited.
 */
const OSRM = (process.env.OSRM_URL || "https://router.project-osrm.org").replace(/\/$/, "");
export type LatLon = { lat: number; lon: number };
export type Route = {
  /** [lon, lat] pairs, ready for a GeoJSON LineString. */
  coordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  provider: "osrm";
};

const cache = new Map<string, { at: number; route: Route | null }>();
const CACHE_MS = 60_000;

const key = (a: LatLon, b: LatLon) =>
  [a.lat, a.lon, b.lat, b.lon].map((v) => v.toFixed(4)).join(",");

async function osrmRoute(from: LatLon, to: LatLon): Promise<Route | null> {
  try {
    const url = `${OSRM}/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
    };
    const first = data.routes?.[0];
    if (!first) return null;
    return {
      coordinates: first.geometry.coordinates,
      distanceMeters: Math.round(first.distance),
      durationSeconds: Math.round(first.duration),
      provider: "osrm",
    };
  } catch {
    return null;
  }
}

export async function drivingRoute(from: LatLon, to: LatLon): Promise<Route | null> {
  const k = key(from, to);
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.route;
  const route = await osrmRoute(from, to);
  cache.set(k, { at: Date.now(), route });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return route;
}

// ── travel time from many points to one (nearest-first dispatch) ─────

/** Straight-line → road fallback used when the router can't be reached: city roads, ~22 km/h. */
export const ROAD_FACTOR = 1.35;
export const CITY_KMH = 22;

export type Travel = { etaMin: number; roadKm: number; source: "road" | "estimate" };

function crowKm(a: LatLon, b: LatLon) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function estimateTravel(from: LatLon, to: LatLon): Travel {
  const roadKm = crowKm(from, to) * ROAD_FACTOR;
  return { etaMin: Math.max(1, Math.round((roadKm / CITY_KMH) * 60)), roadKm: Math.round(roadKm * 10) / 10, source: "estimate" };
}

const tableCache = new Map<string, { at: number; travel: Travel }>();
/** ~110 m grid: people moving a few metres reuse the same answer for a minute. */
const cell = (p: LatLon) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;

/**
 * Road travel time from each origin to `to`, in one OSRM table request (max 50 origins).
 * Anything the router can't answer falls back to the estimate, so callers always get a value.
 */
export async function travelTimesTo(to: LatLon, origins: LatLon[]): Promise<Travel[]> {
  const out: (Travel | null)[] = origins.map((o) => {
    const hit = tableCache.get(`${cell(o)}>${cell(to)}`);
    return hit && Date.now() - hit.at < CACHE_MS ? hit.travel : null;
  });
  const missing = out.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0).slice(0, 50);
  if (missing.length) {
    try {
      const coords = [to, ...missing.map((i) => origins[i])].map((p) => `${p.lon},${p.lat}`).join(";");
      const sources = missing.map((_, k) => k + 1).join(";");
      const url = `${OSRM}/table/v1/driving/${coords}?sources=${sources}&destinations=0&annotations=duration,distance`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const data = (await res.json()) as { durations?: (number | null)[][]; distances?: (number | null)[][] };
        missing.forEach((i, k) => {
          const sec = data.durations?.[k]?.[0];
          const m = data.distances?.[k]?.[0];
          if (typeof sec !== "number" || typeof m !== "number") return;
          const travel: Travel = { etaMin: Math.max(1, Math.round(sec / 60)), roadKm: Math.round(m / 100) / 10, source: "road" };
          out[i] = travel;
          tableCache.set(`${cell(origins[i])}>${cell(to)}`, { at: Date.now(), travel });
        });
        if (tableCache.size > 2000) tableCache.delete(tableCache.keys().next().value as string);
      }
    } catch {
      /* router unreachable: estimates below */
    }
  }
  return out.map((t, i) => t ?? estimateTravel(origins[i], to));
}
