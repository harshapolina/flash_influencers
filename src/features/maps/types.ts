export type MapCoords = {
  lat: number;
  lon: number;
};

/** Fallback map center when GPS / place search is unavailable. */
export const DEFAULT_MAP_CENTER: MapCoords = { lat: 19.076, lon: 72.8777 };

export function hasMapCoords(
  value?: Partial<MapCoords> | null,
): value is MapCoords {
  return (
    typeof value?.lat === "number" &&
    typeof value?.lon === "number" &&
    Number.isFinite(value.lat) &&
    Number.isFinite(value.lon)
  );
}

export type ConfirmedLocation = MapCoords & {
  label: string;
  formattedAddress: string;
  buildingName?: string;
  floor?: string;
  landmark?: string;
  city?: string;
  provider?: string;
};

export type SavedAddress = ConfirmedLocation & {
  id: string;
  name: string;
  createdAt: string;
};

export type NearbyCreatorMeta = {
  distanceKm: number;
  etaMinutes?: number;
  operatingArea?: string;
  instantAvailable?: boolean;
};

export const RADIUS_OPTIONS_KM = [1, 3, 5, 10, 15, 25, 50] as const;

export type JourneyBookingStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "on_the_way"
  | "nearby"
  | "arrived"
  | "in_progress"
  | "completed"
  | "declined";
