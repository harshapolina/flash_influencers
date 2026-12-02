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

function readGps(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation unavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 60_000,
    });
  });
}

async function fromGps(): Promise<AppLocation> {
  const position = await readGps();
  const { place } = await api.reversePlace(position.coords.latitude, position.coords.longitude);
  return toAppLocation(place, "gps");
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
