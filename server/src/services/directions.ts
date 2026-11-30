import { config } from "../config.js";

export type RouteResult = {
  distanceMeters: number;
  durationSeconds: number;
  distanceText: string;
  durationText: string;
  polyline: string;
  provider: "google-routes" | "haversine";
};

function formatDistance(meters: number) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(meters >= 10000 ? 0 : 1)} km`;
}

function formatDuration(seconds: number) {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function haversineMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function haversineRoute(
  origin: { lat: number; lon: number },
  destination: { lat: number; lon: number },
): RouteResult {
  const distanceMeters = Math.round(haversineMeters(origin, destination));
  // Rough urban driving estimate ~25 km/h average
  const durationSeconds = Math.max(60, Math.round((distanceMeters / 25000) * 3600));
  return {
    distanceMeters,
    durationSeconds,
    distanceText: formatDistance(distanceMeters),
    durationText: formatDuration(durationSeconds),
    polyline: "",
    provider: "haversine",
  };
}

export async function computeRoute(
  origin: { lat: number; lon: number },
  destination: { lat: number; lon: number },
): Promise<RouteResult> {
  if (!config.googleMapsApiKey) {
    return haversineRoute(origin, destination);
  }

  try {
    const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": config.googleMapsApiKey,
        "X-Goog-FieldMask":
          "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lon } } },
        destination: {
          location: { latLng: { latitude: destination.lat, longitude: destination.lon } },
        },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
      }),
    });

    if (!res.ok) return haversineRoute(origin, destination);
    const data = (await res.json()) as {
      routes?: Array<{
        distanceMeters?: number;
        duration?: string;
        polyline?: { encodedPolyline?: string };
      }>;
    };
    const route = data.routes?.[0];
    if (!route?.distanceMeters) return haversineRoute(origin, destination);

    const durationSeconds = Number(String(route.duration || "0s").replace(/s$/i, "")) || 0;
    return {
      distanceMeters: route.distanceMeters,
      durationSeconds: durationSeconds || haversineRoute(origin, destination).durationSeconds,
      distanceText: formatDistance(route.distanceMeters),
      durationText: formatDuration(
        durationSeconds || haversineRoute(origin, destination).durationSeconds,
      ),
      polyline: route.polyline?.encodedPolyline || "",
      provider: "google-routes",
    };
  } catch {
    return haversineRoute(origin, destination);
  }
}
