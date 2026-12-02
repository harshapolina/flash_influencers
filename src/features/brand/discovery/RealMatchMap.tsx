import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

const TILE = 256;
// OpenStreetMap standard tiles (no key). Attribution is shown on the map, as OSM requires.
const TILE_URL = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
// Pins closer than this to the location dot get nudged out so both stay readable.
const MIN_PIN_GAP = 54;
const MAX_ZOOM = 17;
const MIN_ZOOM = 3;

function worldPixel(lat: number, lon: number, zoom: number) {
  const scale = TILE * 2 ** zoom;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

/** Continuous zoom at which `radiusKm` spans about 40% of the map's short side. */
function zoomFor(lat: number, radiusKm: number, shortSide: number) {
  const metersPerPixelAtZ0 = 156543.03 * Math.cos((lat * Math.PI) / 180);
  const target = (radiusKm * 1000) / (shortSide * 0.4);
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.log2(metersPerPixelAtZ0 / target)));
}

/** One layer of real tiles at an integer zoom, scaled to the current fractional zoom. */
function TileLayer({
  center,
  zoom,
  tileZoom,
  size,
  centerY,
}: {
  center: { lat: number; lon: number };
  zoom: number;
  tileZoom: number;
  size: { w: number; h: number };
  centerY: number;
}) {
  const scale = 2 ** (zoom - tileZoom);
  const origin = worldPixel(center.lat, center.lon, tileZoom);
  const left = origin.x - (size.w * 0.5) / scale;
  const top = origin.y - (size.h * centerY) / scale;
  const right = left + size.w / scale;
  const bottom = top + size.h / scale;
  const maxTile = 2 ** tileZoom;
  const tiles: { x: number; y: number }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor(right / TILE); tx += 1) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor(bottom / TILE); ty += 1) {
      if (ty >= 0 && ty < maxTile) tiles.push({ x: tx, y: ty });
    }
  }
  return (
    <div className="real-map-layer" style={{ transform: `scale(${scale})` }}>
      {tiles.map((tile) => (
        <img
          key={`${tileZoom}-${tile.x}-${tile.y}`}
          src={TILE_URL(tileZoom, ((tile.x % maxTile) + maxTile) % maxTile, tile.y)}
          alt=""
          draggable={false}
          style={{ left: tile.x * TILE - left, top: tile.y * TILE - top }}
        />
      ))}
    </div>
  );
}

function frameTiles(center: { lat: number; lon: number }, zoom: number, size: { w: number; h: number }, centerY: number) {
  const tileZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom)));
  const scale = 2 ** (zoom - tileZoom);
  const origin = worldPixel(center.lat, center.lon, tileZoom);
  const left = origin.x - (size.w * 0.5) / scale;
  const top = origin.y - (size.h * centerY) / scale;
  const maxTile = 2 ** tileZoom;
  const urls: string[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w / scale) / TILE); tx += 1) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h / scale) / TILE); ty += 1) {
      if (ty >= 0 && ty < maxTile) urls.push(TILE_URL(tileZoom, ((tx % maxTile) + maxTile) % maxTile, ty));
    }
  }
  return urls;
}

export type MapPin = { id: string | number; lat: number; lon: number; node: ReactNode };

export function RealMatchMap({
  center,
  radiusKm,
  pins,
  children,
  centerY = 0.54,
  prefetchKm,
}: {
  center: { lat: number; lon: number };
  /** Area currently shown. Animate it and the map zooms with it. */
  radiusKm: number;
  pins: MapPin[];
  children?: ReactNode;
  centerY?: number;
  /** Warm the tile cache for every zoom level between radiusKm and this, so a scan never shows blanks. */
  prefetchKm?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 340, h: 250 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth || 340, h: el.clientHeight || 250 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const short = Math.min(size.w, size.h);
  useEffect(() => {
    if (!prefetchKm) return;
    const from = zoomFor(center.lat, Math.max(radiusKm, prefetchKm), short);
    const to = zoomFor(center.lat, Math.min(radiusKm, prefetchKm), short);
    const seen = new Set<string>();
    for (let z = Math.floor(from) - 1; z <= Math.ceil(to); z += 0.5) {
      for (const url of frameTiles(center, Math.max(MIN_ZOOM, z), size, centerY)) seen.add(url);
    }
    seen.forEach((url) => {
      const img = new Image();
      img.src = url;
    });
    // Only once per scan target; radiusKm animates and must not retrigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefetchKm, center.lat, center.lon, size.w, size.h]);

  const zoom = zoomFor(center.lat, radiusKm, Math.min(size.w, size.h));
  const tileZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom)));
  const origin = worldPixel(center.lat, center.lon, zoom);
  const metersPerPixel = (156543.03 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** zoom;
  const radiusPx = (radiusKm * 1000) / metersPerPixel;

  return (
    <div className="real-map" ref={ref} style={{ ["--radius-px" as string]: `${radiusPx * 2}px` }}>
      <div className="real-map-tiles" aria-hidden="true">
        {/* Coarser layer underneath keeps the map filled while sharper tiles load. */}
        {tileZoom > MIN_ZOOM && (
          <TileLayer center={center} zoom={zoom} tileZoom={tileZoom - 1} size={size} centerY={centerY} />
        )}
        <TileLayer center={center} zoom={zoom} tileZoom={tileZoom} size={size} centerY={centerY} />
      </div>
      {children}
      {pins.map((pin, index) => {
        const point = worldPixel(pin.lat, pin.lon, zoom);
        let dx = point.x - origin.x;
        let dy = point.y - origin.y;
        const gap = Math.hypot(dx, dy);
        if (gap < MIN_PIN_GAP) {
          const angle = gap > 0.5 ? Math.atan2(dy, dx) : -Math.PI / 4 + index * 1.2;
          dx = Math.cos(angle) * MIN_PIN_GAP;
          dy = Math.sin(angle) * MIN_PIN_GAP;
        }
        return (
          <div
            key={pin.id}
            className="real-map-pin"
            style={{ left: size.w * 0.5 + dx, top: size.h * centerY + dy }}
          >
            {pin.node}
          </div>
        );
      })}
      <small className="real-map-credit">© OpenStreetMap contributors</small>
    </div>
  );
}
