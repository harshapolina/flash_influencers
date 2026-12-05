/**
 * Map provider settings in one place.
 *
 * OpenStreetMap everywhere: OpenFreeMap vector styles drawn by MapLibre (see appMap.ts),
 * and OSRM for road routes on the server (server/src/services/routing.ts).
 */
export const MAP_STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;

export const MAP_ATTRIBUTION = "© OpenFreeMap · © OpenMapTiles · © OpenStreetMap";

export type MapTheme = keyof typeof MAP_STYLES;

export function currentMapTheme(): MapTheme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** MapLibre uses 512px tiles: metres per pixel at zoom 0 on the equator. */
const METERS_PER_PX_Z0 = 78271.517;

export function metersPerPixel(lat: number, zoom: number) {
  return (METERS_PER_PX_Z0 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

/** Zoom at which `radiusKm` spans `fraction` of `pixels` (e.g. 40% of the map's short side). */
export function zoomForRadius(lat: number, radiusKm: number, pixels: number, fraction = 0.4) {
  const target = (radiusKm * 1000) / Math.max(1, pixels * fraction);
  return Math.max(2, Math.min(18, Math.log2((METERS_PER_PX_Z0 * Math.cos((lat * Math.PI) / 180)) / target)));
}
