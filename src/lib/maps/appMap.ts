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

const ROUTE_COLOR = "#0a84ff";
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

/**
 * Light maps get an Apple Maps–like palette on top of the OpenFreeMap "positron" style: warm land,
 * white streets, soft green parks, clear blue water and quiet grey labels.
 */
const APPLE_LIGHT: Record<string, Record<string, unknown>> = {
  background: { "background-color": "#f5f2eb" },
  park: { "fill-color": "#d4ecc6", "fill-opacity": 1 },
  landcover_wood: { "fill-color": "#d4ecc6", "fill-opacity": 0.9 },
  water: { "fill-color": "#a3d2f3" },
  waterway: { "line-color": "#a3d2f3" },
  landuse_residential: { "fill-color": "#f0ece4", "fill-opacity": 0.7 },
  building: { "fill-color": "#e8e3d9", "fill-outline-color": "#ddd6ca" },
  "aeroway-area": { "fill-color": "#ebe6f2" },
  highway_path: { "line-color": "#ffffff" },
  highway_minor: { "line-color": "#ffffff" },
  highway_major_casing: { "line-color": "#e3ddd1" },
  highway_major_inner: { "line-color": "#ffffff" },
  highway_major_subtle: { "line-color": "#ffffff" },
  highway_motorway_casing: { "line-color": "#eccf7f" },
  highway_motorway_inner: { "line-color": "#fbdd83" },
  highway_motorway_subtle: { "line-color": "#fbe5a6" },
  highway_motorway_bridge_casing: { "line-color": "#eccf7f" },
  highway_motorway_bridge_inner: { "line-color": "#fbdd83" },
  tunnel_motorway_casing: { "line-color": "#eccf7f" },
  tunnel_motorway_inner: { "line-color": "#fbe5a6" },
  railway: { "line-color": "#cfc9be" },
  railway_transit: { "line-color": "#cfc9be" },
};

function applyAppleLook(map: maplibregl.Map) {
  for (const layer of map.getStyle().layers ?? []) {
    try {
      const paint = APPLE_LIGHT[layer.id];
      if (paint) for (const [key, value] of Object.entries(paint)) map.setPaintProperty(layer.id, key, value);
      else if (layer.type === "symbol") {
        const place = layer.id.startsWith("label_");
        const waterLabel = layer.id.startsWith("water");
        map.setPaintProperty(layer.id, "text-color", waterLabel ? "#4a8fc4" : place ? "#3c4145" : "#787d82");
        map.setPaintProperty(layer.id, "text-halo-color", "rgba(255,255,255,0.95)");
        map.setPaintProperty(layer.id, "text-halo-width", 1.4);
      }
    } catch {
      /* a layer without that property: leave it as it is */
    }
  }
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
  // A theme switch swaps the whole style; restyle and draw the route again once the new one has loaded.
  map.on("style.load", () => {
    if (theme === "light") applyAppleLook(map);
    drawRoute();
  });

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
        map.easeTo({ center: [points[0].lon, points[0].lat], zoom: Math.min(maxZoom, 16), duration: animate ? 600 : 0 });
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
