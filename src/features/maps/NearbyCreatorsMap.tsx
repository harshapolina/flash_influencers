import { useMemo } from "react";
import type { Creator } from "../../types";
import { InteractiveMap } from "./InteractiveMap";
import { hasMapCoords, type ConfirmedLocation, type MapCoords } from "./types";

type MarkerSpec = MapCoords & { id?: string; color?: string; draggable?: boolean };

export function NearbyCreatorsMap({
  center,
  creators,
  activeCreatorId,
  radiusKm,
  className,
}: {
  center?: ConfirmedLocation | MapCoords | null;
  creators: Creator[];
  activeCreatorId?: number;
  radiusKm?: number;
  className?: string;
}) {
  const mapCenter = hasMapCoords(center) ? center : null;

  const markers = useMemo(() => {
    const list: MarkerSpec[] = [];
    if (mapCenter) {
      list.push({
        id: "search-center",
        lat: mapCenter.lat,
        lon: mapCenter.lon,
        color: "#1c1f1c",
      });
    }
    creators.forEach((creator) => {
      if (!hasMapCoords({ lat: creator.approxLat, lon: creator.approxLon })) return;
      list.push({
        id: `creator-${creator.id}`,
        lat: creator.approxLat!,
        lon: creator.approxLon!,
        color: creator.id === activeCreatorId ? "#879735" : "#94a3b8",
      });
    });
    return list;
  }, [mapCenter, creators, activeCreatorId]);

  if (!mapCenter && markers.length === 0) return null;

  const view = mapCenter || markers[0];
  const zoom = radiusKm != null && radiusKm <= 5 ? 13 : radiusKm != null && radiusKm <= 15 ? 12 : 11;

  return (
    <InteractiveMap
      className={className || "deck-nearby-map"}
      center={view}
      zoom={zoom}
      markers={markers}
    />
  );
}
