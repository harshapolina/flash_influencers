/**
 * Links that open Google Maps (the app on phones, the site elsewhere). These are plain
 * Maps URLs: no API key or billing needed.
 */
type Point = { lat: number; lon: number };

const coords = (p: Point) => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;

/** A pin at an exact point. */
export function googleMapsPlaceUrl(point: Point) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords(point))}`;
}

/** Turn-by-turn directions; `origin` defaults to the phone's current location. */
export function googleMapsDirectionsUrl(destination: Point | string, origin?: Point) {
  const params = new URLSearchParams({
    api: "1",
    destination: typeof destination === "string" ? destination : coords(destination),
    travelmode: "driving",
  });
  if (origin) params.set("origin", coords(origin));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}
