import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { metersPerPixel, zoomForRadius } from "../../../lib/maps/mapConfig";
import { useVectorMap } from "../../../lib/maps/useVectorMap";

// Pins closer than this to the location dot get nudged out so both stay readable.
const MIN_PIN_GAP = 54;

export type MapPin = { id: string | number; lat: number; lon: number; node: ReactNode };

/**
 * Matching map: a GPU-rendered vector map (OpenStreetMap), light or dark
 * with the app theme. `radiusKm` can be animated every frame — the map zooms with it.
 */
export function RealMatchMap({
  center,
  radiusKm,
  pins,
  children,
  centerY = 0.54,
}: {
  center: { lat: number; lon: number };
  /** Area currently shown. Animate it and the map zooms with it. */
  radiusKm: number;
  pins: MapPin[];
  children?: ReactNode;
  centerY?: number;
  /** Kept for compatibility; vector tiles stream fast enough not to need prefetching. */
  prefetchKm?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 340, h: 250 });
  const [, setFrame] = useState(0);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth || 340, h: el.clientHeight || 250 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const short = Math.min(size.w, size.h);
  const zoom = zoomForRadius(center.lat, radiusKm, short);
  const map = useVectorMap(canvasRef, { center, zoom, interactive: false });

  // Follow the scan: jump (not ease) so the zoom tracks the animated radius exactly. The
  // brand's location sits at `centerY` of the frame (a little below the middle).
  const offsetTop = Math.max(0, (centerY - 0.5) * 2 * size.h);
  useEffect(() => {
    if (!map) return;
    map.jumpTo({ lat: center.lat, lon: center.lon }, zoom, offsetTop);
  }, [map, center.lat, center.lon, zoom, offsetTop]);

  // Re-project pins whenever the camera moves.
  useEffect(() => {
    if (!map) return;
    return map.onMove(() => setFrame((n) => n + 1));
  }, [map]);

  const radiusPx = (radiusKm * 1000) / metersPerPixel(center.lat, zoom);
  const originX = size.w * 0.5;
  const originY = size.h * centerY;

  return (
    <div className="real-map vector" ref={wrapRef} style={{ ["--radius-px" as string]: `${radiusPx * 2}px` }}>
      <div className="real-map-canvas" ref={canvasRef} aria-hidden="true" />
      {children}
      {map &&
        pins.map((pin, index) => {
          const point = map.project(pin);
          if (!point) return null;
          let dx = point.x - originX;
          let dy = point.y - originY;
          const gap = Math.hypot(dx, dy);
          if (gap < MIN_PIN_GAP) {
            const angle = gap > 0.5 ? Math.atan2(dy, dx) : -Math.PI / 4 + index * 1.2;
            dx = Math.cos(angle) * MIN_PIN_GAP;
            dy = Math.sin(angle) * MIN_PIN_GAP;
          }
          return (
            <div key={pin.id} className="real-map-pin" style={{ left: originX + dx, top: originY + dy }}>
              {pin.node}
            </div>
          );
        })}
      {map && <small className="real-map-credit">{map.attribution}</small>}
    </div>
  );
}
