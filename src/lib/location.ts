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
  /** GPS uncertainty in metres (GPS fixes only). */
  accuracy?: number;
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

/** Good enough to stop listening early (typical outdoor GPS). */
const TARGET_ACCURACY_M = 25;
/** How long to keep refining the fix before taking the best one so far. */
const REFINE_MS = 8_000;

/**
 * Exact position: the first fix is often a coarse Wi-Fi/cell guess, so keep listening for a
 * few seconds and keep the most accurate reading (stops early once it's within ~25 m).
 */
function readGps(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation unavailable"));
      return;
    }
    let best: GeolocationPosition | null = null;
    let settled = false;
    let watchId = -1;
    let timer = 0;
    const stop = () => {
      settled = true;
      navigator.geolocation.clearWatch(watchId);
      window.clearTimeout(timer);
    };
    const finish = () => {
      if (settled || !best) return;
      stop();
      resolve(best);
    };
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (!best || position.coords.accuracy < best.coords.accuracy) best = position;
        if (position.coords.accuracy <= TARGET_ACCURACY_M) finish();
      },
      (error) => {
        if (best) finish();
        else if (!settled) {
          stop();
          reject(error);
        }
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
    timer = window.setTimeout(finish, REFINE_MS);
  });
}

async function fromGps(): Promise<AppLocation> {
  const { latitude, longitude, accuracy } = (await readGps()).coords;
  const { place } = await api.reversePlace(latitude, longitude);
  const base = toAppLocation(place, "gps");
  return {
    ...base,
    // Keep the device's own coordinates; the lookup only supplies names.
    lat: latitude,
    lon: longitude,
    accuracy: Math.round(accuracy),
    label: [place.area, base.city].filter(Boolean).join(", ") || base.label,
    address: place.label,
  };
}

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
    if (cached && Date.now() - cached.updatedAt < CACHE_TTL_MS) {
      return { ...cached, source: "cached" };
    }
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
