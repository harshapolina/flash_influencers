import { useMemo } from "react";
import { InteractiveMap } from "../../features/maps/InteractiveMap";
import type { MapMarker } from "../../lib/maps";
import { DEFAULT_MAP_CENTER, hasMapCoords } from "../../features/maps/types";

export function LiveMap({
  markers,
  path,
  className,
}: {
  markers: MapMarker[];
  /** Decoded route polyline [lat, lon][] */
  path?: [number, number][];
  className?: string;
}) {
  const center = useMemo(() => {
    const live = markers.find((m) => m.label === "live");
    if (hasMapCoords(live)) return { lat: live.lat, lon: live.lon };
    const dest = markers.find((m) => m.label === "destination");
    if (hasMapCoords(dest)) return { lat: dest.lat, lon: dest.lon };
    if (markers[0]) return { lat: markers[0].lat, lon: markers[0].lon };
    return DEFAULT_MAP_CENTER;
  }, [markers]);

  const mapMarkers = useMemo(
    () =>
      markers.map((m) => ({
        id: m.label || `${m.lat},${m.lon}`,
        lat: m.lat,
        lon: m.lon,
        color: m.label === "destination" ? "#3b82f6" : m.label === "live" ? "#ef4444" : "#1c1f1c",
      })),
    [markers],
  );

  /** Prefer routed polyline; otherwise draw a straight guide between live + destination. */
  const linePath = useMemo(() => {
    if (path && path.length > 1) return path;
    const live = markers.find((m) => m.label === "live");
    const dest = markers.find((m) => m.label === "destination");
    if (live && dest) return [[live.lat, live.lon], [dest.lat, dest.lon]] as [number, number][];
    return undefined;
  }, [path, markers]);

  return (
    <InteractiveMap
      className={className || "live-map-host"}
      center={center}
      zoom={14}
      markers={mapMarkers}
      path={linePath}
    />
  );
}
