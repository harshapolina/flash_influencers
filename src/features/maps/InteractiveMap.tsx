import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapCoords } from "./types";

type MarkerSpec = MapCoords & { id?: string; color?: string; draggable?: boolean };

export function InteractiveMap({
  center,
  zoom = 15,
  markers = [],
  path,
  onPinMove,
  className,
}: {
  center: MapCoords;
  zoom?: number;
  markers?: MarkerSpec[];
  path?: [number, number][];
  onPinMove?: (point: MapCoords) => void;
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const dragRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!hostRef.current || mapRef.current) return;
    const map = L.map(hostRef.current, {
      zoomControl: false,
      attributionControl: true,
    }).setView([center.lat, center.lon], zoom);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resize = () => map.invalidateSize();
    window.setTimeout(resize, 80);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      dragRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- init once
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const hasDragPin = markers.some((m) => m.draggable);
    if (hasDragPin || markers.length <= 1) {
      map.setView([center.lat, center.lon], map.getZoom() || zoom, { animate: true });
    }
  }, [center.lat, center.lon, zoom, markers]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    dragRef.current = null;

    const latLngs: L.LatLngExpression[] = [];

    if (path && path.length > 1) {
      L.polyline(path, {
        color: "#3f5a1f",
        weight: 4,
        opacity: 0.85,
        lineJoin: "round",
        dashArray: path.length === 2 ? "8 10" : undefined,
      }).addTo(layer);
      path.forEach((p) => latLngs.push(p));
    }

    markers.forEach((m) => {
      const color = m.color || (m.draggable ? "#1c1f1c" : "#879735");
      const marker = L.marker([m.lat, m.lon], {
        draggable: Boolean(m.draggable && onPinMove),
        icon: L.divIcon({
          className: "orbitly-map-marker",
          html: `<span style="background:${color}"></span>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
      });
      if (m.draggable && onPinMove) {
        marker.on("dragend", () => {
          const ll = marker.getLatLng();
          onPinMove({ lat: ll.lat, lon: ll.lng });
        });
        dragRef.current = marker;
      }
      marker.addTo(layer);
      latLngs.push([m.lat, m.lon]);
    });

    if (!markers.some((m) => m.draggable) && latLngs.length > 1) {
      map.fitBounds(L.latLngBounds(latLngs), { padding: [28, 28], maxZoom: 15 });
    } else if (latLngs.length === 1) {
      map.setView(latLngs[0], map.getZoom() || zoom);
    }

    window.setTimeout(() => map.invalidateSize(), 40);
  }, [markers, path, onPinMove, zoom]);

  return <div ref={hostRef} className={className || "maps-interactive-host"} />;
}
