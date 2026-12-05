/**
 * Vector base map for the Leaflet maps (search area, pin picker): the same OpenFreeMap style the
 * MapLibre screens use, drawn by MapLibre inside Leaflet, so every map in the app looks the same.
 */
import L from "leaflet";
import "maplibre-gl/dist/maplibre-gl.css";
import "@maplibre/maplibre-gl-leaflet";
import { MAP_STYLES, currentMapTheme } from "./mapConfig";

export function addVectorBase(map: L.Map) {
  return L.maplibreGL({ style: MAP_STYLES[currentMapTheme()] }).addTo(map);
}
