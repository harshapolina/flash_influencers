import type { MapCoords } from "./types";

const EARTH_KM = 6371;

export function haversineKm(a: MapCoords, b: MapCoords): number {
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

/** Rough driving ETA from straight-line km (~22 km/h city average). */
export function estimateEtaMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 1;
  return Math.max(1, Math.round((distanceKm / 22) * 60));
}

export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km)) return "—";
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function fuzzCoords(point: MapCoords, meters = 350): MapCoords {
  const dLat = meters / 111_320;
  const dLon = meters / (111_320 * Math.cos((point.lat * Math.PI) / 180));
  return {
    lat: point.lat + (Math.random() - 0.5) * 2 * dLat,
    lon: point.lon + (Math.random() - 0.5) * 2 * dLon,
  };
}
