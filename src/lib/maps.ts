import type { BookingLocationPoint } from "../types";

export type MapMarker = {
  lat: number;
  lon: number;
  label?: "live" | "destination" | "pin";
};

/** Build a WebView-safe static map image URL (no iframe). */
export function staticMapUrl(
  markers: MapMarker[],
  opts?: { width?: number; height?: number; zoom?: number },
) {
  const width = opts?.width ?? 640;
  const height = opts?.height ?? 360;
  const primary = markers[0];
  if (!primary) return "";

  const centerLat =
    markers.reduce((sum, m) => sum + m.lat, 0) / Math.max(markers.length, 1);
  const centerLon =
    markers.reduce((sum, m) => sum + m.lon, 0) / Math.max(markers.length, 1);

  const zoom = opts?.zoom ?? (markers.length > 1 ? 13 : 15);
  const markerParams = markers
    .map((m) => {
      const color = m.label === "destination" ? "lightblue1" : "red-pushpin";
      return `${m.lat},${m.lon},${color}`;
    })
    .join("|");

  return `https://staticmap.openstreetmap.de/staticmap.php?center=${centerLat},${centerLon}&zoom=${zoom}&size=${width}x${height}&maptype=mapnik&markers=${encodeURIComponent(markerParams)}`;
}

export function googleMapsDirectionsUrl(lat: number, lon: number, label?: string) {
  const destination = encodeURIComponent(label || `${lat},${lon}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=driving&destination_place_id=&q=${destination}`;
}

export function googleMapsSearchUrl(query: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function appleMapsUrl(lat: number, lon: number, label?: string) {
  const q = encodeURIComponent(label || "Location");
  return `https://maps.apple.com/?ll=${lat},${lon}&q=${q}`;
}

export function markersFromBooking(input: {
  lastLocation?: BookingLocationPoint | null;
  destinationLat?: number | null;
  destinationLon?: number | null;
}): MapMarker[] {
  const markers: MapMarker[] = [];
  if (
    typeof input.destinationLat === "number" &&
    typeof input.destinationLon === "number" &&
    Number.isFinite(input.destinationLat) &&
    Number.isFinite(input.destinationLon)
  ) {
    markers.push({
      lat: input.destinationLat,
      lon: input.destinationLon,
      label: "destination",
    });
  }
  if (input.lastLocation) {
    markers.push({
      lat: input.lastLocation.lat,
      lon: input.lastLocation.lon,
      label: "live",
    });
  }
  return markers;
}

/** Google encoded polyline → [lat, lon][] */
export function decodePolyline(encoded: string): [number, number][] {
  if (!encoded) return [];
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lon += result & 1 ? ~(result >> 1) : result >> 1;
    coords.push([lat / 1e5, lon / 1e5]);
  }
  return coords;
}

export function googleMapsNavUrl(originLat: number, originLon: number, destLat: number, destLon: number) {
  return `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLon}&destination=${destLat},${destLon}&travelmode=driving`;
}
