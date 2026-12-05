/**
 * Driving route between two points, from the OpenStreetMap-based OSRM router.
 */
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
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`;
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
