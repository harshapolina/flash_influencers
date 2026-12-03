// Precise location: device GPS, address search, distances and map maths.
// Geocoding uses OpenStreetMap data via Photon (keyless, CORS-friendly) with Nominatim as fallback —
// swap for Google Places / Mappls / Ola Maps with an API key in production.

export type Place = {
  lat: number;
  lng: number;
  /** GPS accuracy in metres (null when picked from search). */
  accuracy: number | null;
  /** Street-level line, e.g. "14 Hill Road, Bandra West". */
  label: string;
  area: string;
  city: string;
  source: "gps" | "search" | "preset";
  at: number;
};

export type SavedPlace = Place & { radiusKm: number };

export const RADIUS_CHOICES = [1, 2, 3, 5, 10, 25] as const;
export const MAX_RADIUS_KM = 50;

type Locality = { area: string; city: string; lat: number; lng: number };

/** Offline gazetteer so search and naming work instantly, even without network. */
export const LOCALITIES: Locality[] = [
  ["Bandra West", "Mumbai", 19.0596, 72.8295],
  ["Bandra Kurla Complex", "Mumbai", 19.0656, 72.8677],
  ["Khar West", "Mumbai", 19.07, 72.837],
  ["Juhu", "Mumbai", 19.1075, 72.8263],
  ["Andheri West", "Mumbai", 19.1364, 72.8296],
  ["Andheri East", "Mumbai", 19.1197, 72.8468],
  ["Powai", "Mumbai", 19.1176, 72.906],
  ["Goregaon East", "Mumbai", 19.1663, 72.8526],
  ["Malad West", "Mumbai", 19.1874, 72.8484],
  ["Dadar", "Mumbai", 19.0178, 72.8478],
  ["Worli", "Mumbai", 19.0176, 72.8174],
  ["Lower Parel", "Mumbai", 18.9953, 72.8302],
  ["Colaba", "Mumbai", 18.9067, 72.8147],
  ["Chembur", "Mumbai", 19.0522, 72.9005],
  ["Vashi", "Navi Mumbai", 19.0771, 72.9986],
  ["Thane West", "Thane", 19.2183, 72.9781],
  ["Hauz Khas", "Delhi", 28.5494, 77.2001],
  ["Saket", "Delhi", 28.5245, 77.2066],
  ["Connaught Place", "Delhi", 28.6315, 77.2167],
  ["Lajpat Nagar", "Delhi", 28.5677, 77.2433],
  ["Greater Kailash", "Delhi", 28.5482, 77.238],
  ["Vasant Kunj", "Delhi", 28.52, 77.159],
  ["Rajouri Garden", "Delhi", 28.6492, 77.122],
  ["Dwarka", "Delhi", 28.5921, 77.046],
  ["Cyber City", "Gurugram", 28.495, 77.0895],
  ["Sector 29", "Gurugram", 28.4669, 77.0657],
  ["Sector 18", "Noida", 28.5708, 77.326],
  ["Indiranagar", "Bengaluru", 12.9784, 77.6408],
  ["Koramangala", "Bengaluru", 12.9352, 77.6245],
  ["HSR Layout", "Bengaluru", 12.9116, 77.6474],
  ["Whitefield", "Bengaluru", 12.9698, 77.75],
  ["Jayanagar", "Bengaluru", 12.925, 77.5938],
  ["MG Road", "Bengaluru", 12.9756, 77.6066],
  ["Malleshwaram", "Bengaluru", 13.0031, 77.5643],
  ["JP Nagar", "Bengaluru", 12.9063, 77.5857],
  ["Hebbal", "Bengaluru", 13.0358, 77.597],
  ["Koregaon Park", "Pune", 18.5362, 73.894],
  ["Kalyani Nagar", "Pune", 18.5463, 73.9033],
  ["Viman Nagar", "Pune", 18.5679, 73.9143],
  ["Baner", "Pune", 18.559, 73.7868],
  ["Aundh", "Pune", 18.558, 73.8075],
  ["Kothrud", "Pune", 18.5074, 73.8077],
  ["Hinjewadi", "Pune", 18.5913, 73.7389],
  ["Wakad", "Pune", 18.5987, 73.765],
  ["Shivajinagar", "Pune", 18.5308, 73.8475],
  ["Banjara Hills", "Hyderabad", 17.4156, 78.4347],
  ["Jubilee Hills", "Hyderabad", 17.4326, 78.4071],
  ["Gachibowli", "Hyderabad", 17.4401, 78.3489],
  ["Hitech City", "Hyderabad", 17.4435, 78.3772],
].map(([area, city, lat, lng]) => ({ area, city, lat, lng }) as Locality);

export const presetPlace = (area: string, radiusKm = 5): SavedPlace => {
  const l = LOCALITIES.find((x) => x.area === area) ?? LOCALITIES[0];
  return { lat: l.lat, lng: l.lng, accuracy: null, label: l.area, area: l.area, city: l.city, source: "preset", at: 0, radiusKm };
};

const R = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in km (haversine). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km: number) {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString("en-IN")} km`;
}

export function nearestLocality(p: { lat: number; lng: number }) {
  let best = LOCALITIES[0];
  let bestD = Infinity;
  for (const l of LOCALITIES) {
    const d = distanceKm(p, l);
    if (d < bestD) [best, bestD] = [l, d];
  }
  return { ...best, km: bestD };
}

export type Accuracy = "high" | "medium" | "low";
export const accuracyLevel = (m: number | null): Accuracy => (m == null || m <= 50 ? "high" : m <= 300 ? "medium" : "low");
export const formatAccuracy = (m: number) => (m < 1000 ? `±${Math.round(m)} m` : `±${(m / 1000).toFixed(1)} km`);

export class LocationError extends Error {}

export type Fix = { lat: number; lng: number; accuracy: number };

/**
 * Asks the device for its most accurate position. Keeps listening while the GPS settles and
 * resolves as soon as accuracy reaches `targetM`, or with the best fix after `maxWaitMs`.
 */
export function locatePrecisely(
  onProgress: (fix: Fix) => void,
  { targetM = 20, maxWaitMs = 15000 }: { targetM?: number; maxWaitMs?: number } = {},
): { promise: Promise<Fix>; cancel: () => void } {
  let cancel = () => {};
  const promise = new Promise<Fix>((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new LocationError("This device can't share its location."));
    if (!window.isSecureContext)
      return reject(new LocationError("Location needs a secure (https) connection. Open the app over https or localhost."));
    let best: Fix | null = null;
    let done = false;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      navigator.geolocation.clearWatch(watch);
      window.clearTimeout(timer);
      fn();
    };
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        if (!best || fix.accuracy <= best.accuracy) {
          best = fix;
          onProgress(fix);
        }
        if (fix.accuracy <= targetM) finish(() => resolve(fix));
      },
      (err) => {
        if (best) return finish(() => resolve(best as Fix));
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location permission is blocked. Allow it for this site in your browser or phone settings."
            : err.code === err.TIMEOUT
              ? "Couldn't get a GPS fix. Move near a window or outdoors and try again."
              : "Location is unavailable. Turn on device location (GPS) and try again.";
        finish(() => reject(new LocationError(msg)));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: maxWaitMs },
    );
    const timer = window.setTimeout(
      () => finish(() => (best ? resolve(best) : reject(new LocationError("Couldn't get a GPS fix. Try again outdoors.")))),
      maxWaitMs,
    );
    cancel = () => finish(() => reject(new LocationError("cancelled")));
  });
  return { promise, cancel: () => cancel() };
}

type NominatimAddress = Record<string, string | undefined>;
type NominatimResult = { lat: string; lon: string; display_name: string; address?: NominatimAddress; name?: string };

const NOMINATIM = "https://nominatim.openstreetmap.org";

function fromNominatim(r: NominatimResult, source: Place["source"], accuracy: number | null): Place {
  const a = r.address ?? {};
  const lat = Number(r.lat);
  const lng = Number(r.lon);
  const near = nearestLocality({ lat, lng });
  const area = a.suburb || a.neighbourhood || a.quarter || a.city_district || a.residential || (near.km < 4 ? near.area : "") || a.town || "";
  const city = a.city || a.town || a.state_district || a.county || near.city;
  const street = [a.house_number, a.building || a.amenity || a.shop, a.road].filter(Boolean).join(" ");
  const label = [street || r.name, area].filter(Boolean).join(", ") || r.display_name.split(",").slice(0, 2).join(",");
  return { lat, lng, accuracy, label, area: area || city, city, source, at: Date.now() };
}

// ---- Photon (komoot) ----

const PHOTON = "https://photon.komoot.io";
const INDIA_BBOX = "68.1,6.5,97.4,35.7";
type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> };

function fromPhoton(f: PhotonFeature, source: Place["source"], accuracy: number | null): Place {
  const a = f.properties;
  const [lng, lat] = f.geometry.coordinates;
  const near = nearestLocality({ lat, lng });
  const area = a.locality || a.district || (near.km < 4 ? near.area : "") || a.city || "";
  const city = a.city || a.county || near.city;
  const street = [a.housenumber, a.street].filter(Boolean).join(" ");
  const named = a.name && a.name !== street && a.name !== area && a.name !== city ? a.name : "";
  const label = [named, street].filter(Boolean).join(", ") || area || city;
  return { lat, lng, accuracy, label, area: area || city, city, source, at: Date.now() };
}

async function photon(path: string, signal?: AbortSignal): Promise<PhotonFeature[]> {
  const res = await fetch(`${PHOTON}${path}`, { signal });
  if (!res.ok) throw new Error(String(res.status));
  const json = (await res.json()) as { features: PhotonFeature[] };
  return json.features.filter((f) => !f.properties.countrycode || f.properties.countrycode === "IN");
}

/** Turns coordinates into a street-level place. Falls back to the nearest known locality offline. */
export async function reverseGeocode(fix: Fix, source: Place["source"] = "gps"): Promise<Place> {
  try {
    const [f] = await photon(`/reverse?lat=${fix.lat}&lon=${fix.lng}&limit=1`);
    if (f) return { ...fromPhoton(f, source, fix.accuracy), lat: fix.lat, lng: fix.lng };
  } catch {
    /* fall through to Nominatim */
  }
  try {
    const res = await fetch(`${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${fix.lat}&lon=${fix.lng}`, {
      headers: { "Accept-Language": "en" },
    });
    if (!res.ok) throw new Error(String(res.status));
    const r = (await res.json()) as NominatimResult;
    return { ...fromNominatim(r, source, fix.accuracy), lat: fix.lat, lng: fix.lng };
  } catch {
    const near = nearestLocality(fix);
    const label = near.km < 3 ? `Near ${near.area}` : `${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}`;
    return { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, label, area: near.km < 5 ? near.area : near.city, city: near.city, source, at: Date.now() };
  }
}

export function searchLocal(q: string): Place[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  return LOCALITIES.filter((l) => `${l.area} ${l.city}`.toLowerCase().includes(s))
    .slice(0, 5)
    .map((l) => ({ lat: l.lat, lng: l.lng, accuracy: null, label: l.area, area: l.area, city: l.city, source: "search" as const, at: Date.now() }));
}

/** Address / landmark search across India, biased towards `near` when given. */
export async function searchPlaces(
  q: string,
  signal?: AbortSignal,
  near?: { lat: number; lng: number; city?: string },
): Promise<Place[]> {
  try {
    const bias = near ? `&lat=${near.lat}&lon=${near.lng}&zoom=12&location_bias_scale=0.5` : "";
    const ask = (text: string) => photon(`/api/?q=${encodeURIComponent(text)}&limit=8&lang=en&bbox=${INDIA_BBOX}${bias}`, signal);
    // Also ask with the user's city appended — fuzzy search ranks local landmarks far better that way.
    const withCity = near?.city && !q.toLowerCase().includes(near.city.toLowerCase()) ? `${q} ${near.city}` : null;
    const [plain, local] = await Promise.all([ask(q), withCity ? ask(withCity).catch(() => []) : Promise.resolve([])]);
    const places: Place[] = [];
    for (const f of [...local, ...plain]) {
      const p = fromPhoton(f, "search", null);
      if (!places.some((x) => distanceKm(x, p) < 0.05)) places.push(p);
    }
    // Nearby results (within 60 km) first, keeping relevance order inside each group.
    const isNear = (p: Place) => (near ? distanceKm(near, p) <= 60 : true);
    return [...places.filter(isNear), ...places.filter((p) => !isNear(p))].slice(0, 6);
  } catch (e) {
    if (signal?.aborted) throw e;
  }
  const res = await fetch(`${NOMINATIM}/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=6&q=${encodeURIComponent(q)}`, {
    signal,
    headers: { "Accept-Language": "en" },
  });
  if (!res.ok) throw new Error(String(res.status));
  const rows = (await res.json()) as NominatimResult[];
  return rows.map((r) => fromNominatim(r, "search", null));
}

// ---- Web-Mercator maths for the tile map ----

export const TILE = 256;
const worldPx = (z: number) => TILE * 2 ** z;

export function project(p: { lat: number; lng: number }, z: number) {
  const s = Math.sin(rad(p.lat));
  return {
    x: ((p.lng + 180) / 360) * worldPx(z),
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * worldPx(z),
  };
}

export const metresPerPixel = (lat: number, z: number) => (40075016.686 * Math.cos(rad(lat))) / worldPx(z);

/** Highest zoom at which a circle of `radiusKm` still fits `fraction` of the map width. */
export function zoomForRadius(lat: number, radiusKm: number, widthPx: number, fraction = 0.72) {
  for (let z = 18; z > 3; z--) if ((2 * radiusKm * 1000) / metresPerPixel(lat, z) <= widthPx * fraction) return z;
  return 3;
}
