import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const pinIcon = L.divIcon({
  className: "ob-map-pin",
  html: '<span class="ob-map-pin-head"></span><span class="ob-map-pin-tail"></span>',
  iconSize: [30, 42],
  iconAnchor: [15, 30],
});

/**
 * Small map with a draggable pin. Users drag the pin (or tap the map) onto their exact building;
 * `onMove` fires with the new point once the drag ends.
 */
export function MapPin({
  lat,
  lon,
  accuracy,
  onMove,
}: {
  lat: number;
  lon: number;
  accuracy?: number;
  onMove: (point: { lat: number; lon: number }) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.Marker | null>(null);
  const circle = useRef<L.Circle | null>(null);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: false, attributionControl: true }).setView([lat, lon], 17);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap",
    }).addTo(m);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    m.attributionControl.setPrefix(false);
    const mk = L.marker([lat, lon], { draggable: true, icon: pinIcon, autoPan: true }).addTo(m);
    mk.on("dragend", () => {
      const p = mk.getLatLng();
      moveRef.current({ lat: p.lat, lon: p.lng });
    });
    m.on("click", (e: L.LeafletMouseEvent) => {
      mk.setLatLng(e.latlng);
      moveRef.current({ lat: e.latlng.lat, lon: e.latlng.lng });
    });
    map.current = m;
    marker.current = mk;
    // The sheet animates in; recompute size once it settles.
    const t = window.setTimeout(() => m.invalidateSize(), 350);
    return () => {
      window.clearTimeout(t);
      m.remove();
      map.current = null;
      marker.current = null;
      circle.current = null;
    };
    // Created once; position updates are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    const mk = marker.current;
    if (!m || !mk) return;
    const current = mk.getLatLng();
    if (Math.abs(current.lat - lat) > 1e-7 || Math.abs(current.lng - lon) > 1e-7) {
      mk.setLatLng([lat, lon]);
      m.setView([lat, lon], Math.max(m.getZoom(), 16));
    }
    circle.current?.remove();
    circle.current =
      accuracy && accuracy > 15
        ? L.circle([lat, lon], {
            radius: Math.min(accuracy, 5000),
            color: "#5cbcf0",
            weight: 1,
            fillOpacity: 0.12,
            interactive: false,
          }).addTo(m)
        : null;
  }, [lat, lon, accuracy]);

  return (
    <div className="ob-map">
      <div ref={box} className="ob-map-canvas" role="application" aria-label="Map — drag the pin to your exact spot" />
      <p className="ob-map-hint">Drag the pin or tap the map to set the exact spot</p>
    </div>
  );
}
