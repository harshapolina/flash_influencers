import { api, type PlaceResult } from "./api";

export type AppLocation = {
  label: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  source: "gps" | "ip" | "cached" | "manual";
  updatedAt: number;
  /** GPS accuracy radius in metres (only for GPS fixes). */
  accuracy?: number;
  /** Street-level line for exact spots, e.g. "Hill Road, Bandra West". */
  street?: string;
  /** Full street address from the reverse lookup (GPS fixes only). */
  address?: string;
};

export type LocationStatus = "idle" | "loading" | "ready" | "denied" | "error";

const CACHE_KEY = "orbit.appLocation.v1";
const CACHE_TTL_MS = 30 * 60 * 1000;

export function loadCachedLocation(): AppLocation | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppLocation;
    if (!parsed?.label || !Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lon)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedLocation(location: AppLocation) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(location));
  } catch {
    /* ignore */
  }
}

export function formatLocationLabel(place: Pick<PlaceResult, "city" | "region" | "country" | "label">) {
  const short = [place.city, place.region || place.country].filter(Boolean).join(", ");
  return short || place.label;
}

function toAppLocation(
  place: PlaceResult,
  source: AppLocation["source"],
): AppLocation {
  return {
    label: formatLocationLabel(place),
    city: place.city || place.label.split(",")[0]?.trim() || "Unknown",
    region: place.region || "",
    country: place.country || "",
    lat: place.lat,
    lon: place.lon,
    source,
    updatedAt: Date.now(),
  };
}

export type GpsFix = { lat: number; lon: number; accuracy: number };

export class LocationError extends Error {
  constructor(
    message: string,
    public code: "denied" | "unavailable" | "timeout" | "insecure" | "cancelled",
  ) {
    super(message);
  }
}

/**
 * Asks the device for its most accurate position. A single getCurrentPosition often returns a coarse
 * Wi-Fi/cell fix first, so we keep listening while the GPS settles and stop once accuracy reaches
 * `targetM` (or hand back the best fix after `maxWaitMs`).
 */
export function locatePrecisely(
  onProgress?: (fix: GpsFix) => void,
  { targetM = 25, maxWaitMs = 15000 }: { targetM?: number; maxWaitMs?: number } = {},
): { promise: Promise<GpsFix>; cancel: () => void } {
  let cancel = () => {};
  const promise = new Promise<GpsFix>((resolve, reject) => {
    if (!navigator.geolocation) return reject(new LocationError("This device can't share its location.", "unavailable"));
    if (typeof window !== "undefined" && !window.isSecureContext)
      return reject(new LocationError("Location needs a secure (https) connection.", "insecure"));
    let best: GpsFix | null = null;
    let done = false;
    let watchId = -1;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      if (watchId >= 0) navigator.geolocation.clearWatch(watchId);
      window.clearTimeout(timer);
      fn();
    };
    const timer = window.setTimeout(
      () =>
        finish(() =>
          best ? resolve(best) : reject(new LocationError("Couldn't get a GPS fix. Move near a window or outdoors.", "timeout")),
        ),
      maxWaitMs,
    );
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fix = { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy };
        if (!best || fix.accuracy <= best.accuracy) {
          best = fix;
          onProgress?.(fix);
        }
        if (fix.accuracy <= targetM) finish(() => resolve(fix));
      },
      (err) => {
        if (best) return finish(() => resolve(best!));
        finish(() =>
          reject(
            err.code === err.PERMISSION_DENIED
              ? new LocationError("Location permission is blocked. Allow it in your browser or phone settings.", "denied")
              : err.code === err.TIMEOUT
                ? new LocationError("Couldn't get a GPS fix. Move near a window or outdoors.", "timeout")
                : new LocationError("Location is unavailable. Turn on device location (GPS).", "unavailable"),
          ),
        );
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs },
    );
    cancel = () => finish(() => reject(new LocationError("cancelled", "cancelled")));
  });
  return { promise, cancel: () => cancel() };
}

/** First part of a full address — the street / building line. */
export function streetLine(label: string) {
  return label.split(",").slice(0, 2).map((s) => s.trim()).join(", ");
}

export async function placeFromFix(fix: GpsFix): Promise<AppLocation> {
  try {
    const { place } = await api.reversePlace(fix.lat, fix.lon);
    return { ...toAppLocation({ ...place, lat: fix.lat, lon: fix.lon }, "gps"), accuracy: fix.accuracy, street: streetLine(place.label) };
  } catch {
    return {
      label: `${fix.lat.toFixed(5)}, ${fix.lon.toFixed(5)}`,
      city: "",
      region: "",
      country: "",
      lat: fix.lat,
      lon: fix.lon,
      source: "gps",
      updatedAt: Date.now(),
      accuracy: fix.accuracy,
    };
  }
}

async function fromGps(): Promise<AppLocation> {
  const fix = await locatePrecisely().promise;
  return placeFromFix(fix);
}

const EARTH_KM = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km: number) {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString("en-IN")} km`;
}

export const formatAccuracy = (m: number) => (m < 1000 ? `±${Math.round(m)} m` : `±${(m / 1000).toFixed(1)} km`);
export const accuracyLevel = (m?: number) => (m == null || m <= 50 ? "high" : m <= 300 ? "medium" : "low");

async function fromIp(): Promise<AppLocation> {
  const { place } = await api.ipPlace();
  return toAppLocation(place, "ip");
}

/** GPS first (exact), then IP fallback via /places — company-style resolve. */
export async function resolveDeviceLocation(options?: {
  force?: boolean;
  allowCache?: boolean;
}): Promise<AppLocation> {
  const allowCache = options?.allowCache !== false;
  if (!options?.force && allowCache) {
    const cached = loadCachedLocation();
    // Keep the original source so an IP guess is never mistaken for a GPS fix later on.
    if (cached && Date.now() - cached.updatedAt < CACHE_TTL_MS) return cached;
  }

  try {
    const gps = await fromGps();
    saveCachedLocation(gps);
    return gps;
  } catch {
    const ip = await fromIp();
    saveCachedLocation(ip);
    return ip;
  }
}
