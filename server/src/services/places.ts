import { config } from "../config.js";

export type PlaceResult = {
  id: number | string;
  label: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
  provider: "photon" | "nominatim" | "google" | "geoapify" | "locationiq";
};

const NOMINATIM = "https://nominatim.openstreetmap.org";
const PHOTON = "https://photon.komoot.io";
const osmHeaders = {
  Accept: "application/json",
  "User-Agent": "Orbitly/1.0 (creator-marketing; contact: editcomediaofficial@gmail.com)",
};

type NominatimPlace = {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, string>;
};

function fromNominatim(place: NominatimPlace): PlaceResult {
  const address = place.address || {};
  return {
    id: place.place_id,
    label: place.display_name,
    city:
      address.city ||
      address.town ||
      address.village ||
      address.suburb ||
      address.hamlet ||
      address.county ||
      "",
    region: address.state || address.region || "",
    country: address.country || "",
    lat: Number(place.lat),
    lon: Number(place.lon),
    provider: "nominatim",
  };
}

function fromPhoton(feature: {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, string | number | undefined>;
}): PlaceResult | null {
  const coords = feature.geometry?.coordinates;
  const props = feature.properties || {};
  if (!coords || coords.length < 2) return null;
  const [lon, lat] = coords;
  const parts = [
    props.name,
    props.street,
    props.city || props.town || props.village || props.county,
    props.state,
    props.country,
  ].filter(Boolean);
  return {
    id: String(props.osm_id || `${lat},${lon}`),
    label: parts.join(", ") || `${lat}, ${lon}`,
    city: String(props.city || props.town || props.village || props.county || ""),
    region: String(props.state || ""),
    country: String(props.country || ""),
    lat: Number(lat),
    lon: Number(lon),
    provider: "photon",
  };
}

async function photonSearch(q: string, limit = 8): Promise<PlaceResult[]> {
  const url = `${PHOTON}/api/?q=${encodeURIComponent(q)}&limit=${limit}&lang=en`;
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Photon search unavailable");
  const data = (await response.json()) as { features?: unknown[] };
  return (data.features || [])
    .map((f) => fromPhoton(f as Parameters<typeof fromPhoton>[0]))
    .filter((p): p is PlaceResult => Boolean(p));
}

async function photonReverse(lat: number, lon: number): Promise<PlaceResult | null> {
  const url = `${PHOTON}/reverse?lat=${lat}&lon=${lon}&lang=en`;
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  const data = (await response.json()) as { features?: unknown[] };
  const first = data.features?.[0];
  return first ? fromPhoton(first as Parameters<typeof fromPhoton>[0]) : null;
}

async function nominatimSearch(q: string, limit = 8): Promise<PlaceResult[]> {
  const url = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=${limit}&q=${encodeURIComponent(q)}`;
  const response = await fetch(url, { headers: osmHeaders });
  if (!response.ok) throw new Error("Nominatim search unavailable");
  const data = (await response.json()) as NominatimPlace[];
  return data.map(fromNominatim);
}

async function nominatimReverse(lat: number, lon: number): Promise<PlaceResult> {
  const url = `${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lon}`;
  const response = await fetch(url, { headers: osmHeaders });
  if (!response.ok) throw new Error("Nominatim reverse unavailable");
  return fromNominatim((await response.json()) as NominatimPlace);
}

function componentLongName(
  comps: Array<{ longText?: string; long_name?: string; types?: string[] }> | undefined,
  type: string,
) {
  return (
    comps?.find((c) => (c.types || []).includes(type))?.longText ||
    comps?.find((c) => (c.types || []).includes(type))?.long_name ||
    ""
  );
}

/** Google Places API (New) — legacy Places Autocomplete is disabled on many projects. */
async function googleSearch(q: string): Promise<PlaceResult[] | null> {
  if (!config.googleMapsApiKey) return null;
  const autoRes = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": config.googleMapsApiKey,
      "X-Goog-FieldMask":
        "suggestions.placePrediction.placeId,suggestions.placePrediction.text",
    },
    body: JSON.stringify({
      input: q,
      includedRegionCodes: ["in"],
    }),
  });
  if (!autoRes.ok) return null;
  const auto = (await autoRes.json()) as {
    suggestions?: Array<{
      placePrediction?: { placeId?: string; text?: { text?: string } };
    }>;
  };
  const out: PlaceResult[] = [];
  for (const [index, suggestion] of (auto.suggestions || []).slice(0, 6).entries()) {
    const placeId = suggestion.placePrediction?.placeId;
    const fallbackLabel = suggestion.placePrediction?.text?.text || q;
    if (!placeId) continue;
    const detailsRes = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`,
      {
        headers: {
          "X-Goog-Api-Key": config.googleMapsApiKey,
          "X-Goog-FieldMask": "id,formattedAddress,location,addressComponents",
        },
      },
    );
    if (!detailsRes.ok) continue;
    const details = (await detailsRes.json()) as {
      id?: string;
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      addressComponents?: Array<{ longText?: string; types?: string[] }>;
    };
    if (details.location?.latitude == null || details.location?.longitude == null) continue;
    out.push({
      id: details.id || placeId || index + 1,
      label: details.formattedAddress || fallbackLabel,
      city:
        componentLongName(details.addressComponents, "locality") ||
        componentLongName(details.addressComponents, "administrative_area_level_2"),
      region: componentLongName(details.addressComponents, "administrative_area_level_1"),
      country: componentLongName(details.addressComponents, "country"),
      lat: details.location.latitude,
      lon: details.location.longitude,
      provider: "google",
    });
  }
  return out;
}

async function googleReverse(lat: number, lon: number): Promise<PlaceResult | null> {
  if (!config.googleMapsApiKey) return null;
  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lon}&key=${config.googleMapsApiKey}`;
  const response = await fetch(url);
  if (!response.ok) return null;
  const data = (await response.json()) as {
    status?: string;
    results?: Array<{
      formatted_address?: string;
      address_components?: Array<{ long_name: string; types: string[] }>;
      geometry?: { location?: { lat: number; lng: number } };
    }>;
  };
  if (data.status && data.status !== "OK") return null;
  const top = data.results?.[0];
  if (!top?.geometry?.location) return null;
  const comps = top.address_components || [];
  return {
    id: 1,
    label: top.formatted_address || `${lat}, ${lon}`,
    city:
      comps.find((c) => c.types.includes("locality"))?.long_name ||
      comps.find((c) => c.types.includes("administrative_area_level_2"))?.long_name ||
      "",
    region: comps.find((c) => c.types.includes("administrative_area_level_1"))?.long_name || "",
    country: comps.find((c) => c.types.includes("country"))?.long_name || "",
    lat: top.geometry.location.lat,
    lon: top.geometry.location.lng,
    provider: "google",
  };
}

async function googleGeocode(q: string): Promise<PlaceResult | null> {
  if (!config.googleMapsApiKey) return null;
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(q)}&key=${config.googleMapsApiKey}`;
  const response = await fetch(url);
  if (!response.ok) return null;
  const data = (await response.json()) as {
    status?: string;
    results?: Array<{
      formatted_address?: string;
      address_components?: Array<{ long_name: string; types: string[] }>;
      geometry?: { location?: { lat: number; lng: number } };
    }>;
  };
  if (data.status && data.status !== "OK") return null;
  const top = data.results?.[0];
  if (!top?.geometry?.location) return null;
  const comps = top.address_components || [];
  return {
    id: 1,
    label: top.formatted_address || q,
    city:
      comps.find((c) => c.types.includes("locality"))?.long_name ||
      comps.find((c) => c.types.includes("administrative_area_level_2"))?.long_name ||
      "",
    region: comps.find((c) => c.types.includes("administrative_area_level_1"))?.long_name || "",
    country: comps.find((c) => c.types.includes("country"))?.long_name || "",
    lat: top.geometry.location.lat,
    lon: top.geometry.location.lng,
    provider: "google",
  };
}

async function geoapifySearch(q: string): Promise<PlaceResult[] | null> {
  if (!config.geoapifyApiKey) return null;
  const url = `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(q)}&limit=8&apiKey=${config.geoapifyApiKey}`;
  const response = await fetch(url);
  if (!response.ok) return null;
  const data = (await response.json()) as {
    features?: Array<{
      properties?: {
        place_id?: string;
        formatted?: string;
        city?: string;
        state?: string;
        country?: string;
        lat?: number;
        lon?: number;
      };
    }>;
  };
  return (data.features || [])
    .map((f, index) => {
      const p = f.properties || {};
      if (p.lat == null || p.lon == null) return null;
      return {
        id: p.place_id || index + 1,
        label: p.formatted || q,
        city: p.city || "",
        region: p.state || "",
        country: p.country || "",
        lat: p.lat,
        lon: p.lon,
        provider: "geoapify" as const,
      };
    })
    .filter((p): p is PlaceResult => Boolean(p));
}

async function locationIqSearch(q: string): Promise<PlaceResult[] | null> {
  if (!config.locationIqApiKey) return null;
  const url = `https://us1.locationiq.com/v1/search?key=${config.locationIqApiKey}&q=${encodeURIComponent(q)}&format=json&addressdetails=1&limit=8`;
  const response = await fetch(url);
  if (!response.ok) return null;
  const data = (await response.json()) as Array<{
    place_id: number;
    display_name: string;
    lat: string;
    lon: string;
    address?: Record<string, string>;
  }>;
  return data.map((place) => ({
    ...fromNominatim(place),
    provider: "locationiq" as const,
  }));
}

export async function searchPlaces(q: string): Promise<{ places: PlaceResult[]; provider: string }> {
  const google = await googleSearch(q).catch(() => null);
  if (google?.length) return { places: google, provider: "google" };

  const geoapify = await geoapifySearch(q).catch(() => null);
  if (geoapify?.length) return { places: geoapify, provider: "geoapify" };

  const locationIq = await locationIqSearch(q).catch(() => null);
  if (locationIq?.length) return { places: locationIq, provider: "locationiq" };

  try {
    const photon = await photonSearch(q);
    if (photon.length) return { places: photon, provider: "photon" };
  } catch {
    /* fall through */
  }

  const nominatim = await nominatimSearch(q);
  return { places: nominatim, provider: "nominatim" };
}

export async function reversePlace(lat: number, lon: number): Promise<PlaceResult> {
  const google = await googleReverse(lat, lon).catch(() => null);
  if (google) return google;
  const photon = await photonReverse(lat, lon).catch(() => null);
  if (photon) return photon;
  return nominatimReverse(lat, lon);
}

export async function geocodePlace(q: string): Promise<PlaceResult> {
  const google = await googleGeocode(q).catch(() => null);
  if (google) return google;
  const { places } = await searchPlaces(q);
  if (!places[0]) throw new Error("No matching place found");
  return places[0];
}

export function placesStatus() {
  return {
    photon: true,
    nominatim: true,
    googleMaps: Boolean(config.googleMapsApiKey),
    geoapify: Boolean(config.geoapifyApiKey),
    locationIq: Boolean(config.locationIqApiKey),
    providers: [
      ...(config.googleMapsApiKey ? ["google"] : []),
      ...(config.geoapifyApiKey ? ["geoapify"] : []),
      ...(config.locationIqApiKey ? ["locationiq"] : []),
      "photon",
      "nominatim",
    ],
  };
}
