/**
 * One small map interface the screens draw on: OpenStreetMap data as GPU-rendered vector
 * tiles (OpenFreeMap styles, drawn by MapLibre). Screens only use this interface, so the
 * renderer can change in one place.
 */
import maplibregl, { type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MAP_ATTRIBUTION, MAP_STYLES, type MapTheme } from "./mapConfig";

export type LatLon = { lat: number; lon: number };
export type Padding = { top: number; bottom: number; left: number; right: number };
export type MapMarker = { setPosition: (at: LatLon) => void; remove: () => void };

export type AppMap = {
  /** Map data credit to show on the map. */
  attribution: string;
  /** Centre on `target` at `zoom`; `offsetTopPx` pushes the target down the frame by half that. */
  jumpTo: (target: LatLon, zoom: number, offsetTopPx?: number) => void;
  /** Pixel position of a point inside the map container, or null before the first frame. */
  project: (at: LatLon) => { x: number; y: number } | null;
  fitPoints: (points: LatLon[], padding: Padding, options: { animate: boolean; maxZoom: number }) => void;
  /** Called on every camera change (pan, zoom, resize). Returns an unsubscribe function. */
  onMove: (callback: () => void) => () => void;
  /** Road route as a solid line, or a dashed straight line while the real route is unknown. */
  setRoute: (coords: LatLon[] | null, dashed: boolean) => void;
  addMarker: (element: HTMLElement, anchor: "center" | "bottom", at: LatLon) => MapMarker;
  setTheme: (theme: MapTheme) => void;
  destroy: () => void;
};

export type MapOptions = { center: LatLon; zoom: number; interactive: boolean; theme: MapTheme };

const ROUTE_COLOR = "#1f80bb";
const casingColor = (theme: MapTheme) => (theme === "dark" ? "#0b0e0b" : "#ffffff");

/** Metres per pixel for MapLibre zoom units. */
const METERS_PER_PX_Z0 = 78271.517;
const metersPerPx = (lat: number, zoom: number) => (METERS_PER_PX_Z0 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

/** Camera centre that puts `target` `offsetTopPx / 2` pixels below the middle of the frame. */
function shiftedCenter(target: LatLon, zoom: number, offsetTopPx: number): LatLon {
  if (!offsetTopPx) return target;
  const meters = (offsetTopPx / 2) * metersPerPx(target.lat, zoom);
  return { lat: target.lat + meters / 111_320, lon: target.lon };
}

export function createAppMap(container: HTMLElement, options: MapOptions): Promise<AppMap> {
  let theme = options.theme;
  const map = new maplibregl.Map({
    container,
    style: MAP_STYLES[theme],
    center: [options.center.lon, options.center.lat],
    zoom: options.zoom,
    interactive: options.interactive,
    attributionControl: false,
    fadeDuration: 0,
    // Hand the GPU fewer pixels on dense screens; keeps panning smooth on phones.
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
  });
  map.touchZoomRotate?.disableRotation();
  map.dragRotate?.disable();
  const resize = new ResizeObserver(() => map.resize());
  resize.observe(container);

  let route: { coords: LatLon[]; dashed: boolean } | null = null;
  const drawRoute = () => {
    if (!map.isStyleLoaded()) return;
    const data = {
      type: "Feature" as const,
      properties: {},
      geometry: { type: "LineString" as const, coordinates: (route?.coords || []).map((p) => [p.lon, p.lat]) },
    };
    const source = map.getSource("app-route") as GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      map.setPaintProperty("app-route-line", "line-dasharray", route?.dashed ? [1.5, 1.5] : undefined);
      return;
    }
    if (!route) return;
    map.addSource("app-route", { type: "geojson", data });
    map.addLayer({
      id: "app-route-casing",
      type: "line",
      source: "app-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": casingColor(theme), "line-width": 8, "line-opacity": 0.9 },
    });
    map.addLayer({
      id: "app-route-line",
      type: "line",
      source: "app-route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ROUTE_COLOR,
        "line-width": 4.5,
        ...(route.dashed ? { "line-dasharray": [1.5, 1.5] } : {}),
      },
    });
  };
  // A theme switch swaps the whole style; draw the route again once the new one has loaded.
  map.on("style.load", drawRoute);

  const appMap: AppMap = {
    attribution: MAP_ATTRIBUTION,
    jumpTo(target, zoom, offsetTopPx = 0) {
      const center = shiftedCenter(target, zoom, offsetTopPx);
      map.jumpTo({ center: [center.lon, center.lat], zoom });
    },
    project(at) {
      return map.project([at.lon, at.lat]);
    },
    fitPoints(points, padding, { animate, maxZoom }) {
      if (!points.length) return;
      if (points.length === 1) {
        map.easeTo({ center: [points[0].lon, points[0].lat], zoom: 14, duration: animate ? 600 : 0 });
        return;
      }
      const first: [number, number] = [points[0].lon, points[0].lat];
      const bounds = points.reduce((b, p) => b.extend([p.lon, p.lat]), new maplibregl.LngLatBounds(first, first));
      map.fitBounds(bounds, { padding, duration: animate ? 600 : 0, maxZoom });
    },
    onMove(callback) {
      map.on("move", callback);
      map.on("resize", callback);
      return () => {
        map.off("move", callback);
        map.off("resize", callback);
      };
    },
    setRoute(coords, dashed) {
      route = coords?.length ? { coords, dashed } : null;
      drawRoute();
    },
    addMarker(element, anchor, at) {
      const marker = new maplibregl.Marker({ element, anchor }).setLngLat([at.lon, at.lat]).addTo(map);
      return {
        setPosition: (next) => {
          marker.setLngLat([next.lon, next.lat]);
        },
        remove: () => {
          marker.remove();
        },
      };
    },
    setTheme(next) {
      if (next === theme) return;
      theme = next;
      map.setStyle(MAP_STYLES[next]);
    },
    destroy() {
      resize.disconnect();
      map.remove();
    },
  };

  return new Promise((resolve) => {
    if (map.isStyleLoaded()) resolve(appMap);
    else map.once("load", () => resolve(appMap));
  });
}
