export type LatLon = { lat: number; lon: number };

const EARTH_KM = 6371;

export function haversineKm(a: LatLon, b: LatLon): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return EARTH_KM * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function estimateEtaMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 1;
  return Math.max(1, Math.round((distanceKm / 22) * 60));
}

/** City centroids used to backfill seed creators without stored coords. */
export const CITY_COORDS: Record<string, LatLon> = {
  mumbai: { lat: 19.076, lon: 72.8777 },
  pune: { lat: 18.5204, lon: 73.8567 },
  delhi: { lat: 28.6139, lon: 77.209 },
  "new delhi": { lat: 28.6139, lon: 77.209 },
  "delhi ncr": { lat: 28.5355, lon: 77.391 },
  bengaluru: { lat: 12.9716, lon: 77.5946 },
  bangalore: { lat: 12.9716, lon: 77.5946 },
  hyderabad: { lat: 17.385, lon: 78.4867 },
  chennai: { lat: 13.0827, lon: 80.2707 },
  kolkata: { lat: 22.5726, lon: 88.3639 },
  ahmedabad: { lat: 23.0225, lon: 72.5714 },
  jaipur: { lat: 26.9124, lon: 75.7873 },
  chandigarh: { lat: 30.7333, lon: 76.7794 },
  goa: { lat: 15.2993, lon: 74.124 },
  indore: { lat: 22.7196, lon: 75.8577 },
  lucknow: { lat: 26.8467, lon: 80.9462 },
};

export function coordsForCity(city?: string): LatLon | null {
  if (!city) return null;
  const key = city.trim().toLowerCase();
  if (CITY_COORDS[key]) return CITY_COORDS[key];
  const partial = Object.keys(CITY_COORDS).find((k) => key.includes(k) || k.includes(key));
  return partial ? CITY_COORDS[partial] : null;
}

export function toGeoJsonPoint(lon: number, lat: number) {
  return { type: "Point" as const, coordinates: [lon, lat] as [number, number] };
}

export function fuzzForPrivacy(point: LatLon, meters = 400): LatLon {
  const dLat = meters / 111_320;
  const dLon = meters / (111_320 * Math.cos((point.lat * Math.PI) / 180) || 1);
  const seed = Math.abs(Math.sin(point.lat * 12.9898 + point.lon * 78.233)) % 1;
  return {
    lat: point.lat + (seed - 0.5) * 2 * dLat,
    lon: point.lon + (seed - 0.5) * 2 * dLon,
  };
}
