import { useEffect, useState } from "react";
import { PLATFORM_FEE_RATE, formatInr } from "../../data";
import { api, type PlaceResult } from "../../lib/api";
import { getCurrentPosition } from "../../lib/geo";
import { Icon } from "../../lib/icons";
import type { BookingType, Creator } from "../../types";
import { LocationPickerScreen, hasMapCoords, type ConfirmedLocation } from "../../features/maps";

export function BookingSheet({
  creator,
  successId,
  bookingType = "scheduled",
  initialLocation,
  onSuccess,
  onClose,
}: {
  creator: Creator;
  successId: string | null;
  bookingType?: BookingType;
  /** Prefill from instant search / previous pin. */
  initialLocation?: Partial<ConfirmedLocation> | null;
  onSuccess: (payload: {
    deliverable: string;
    price: number;
    date: string;
    location: string;
    destinationLat?: number;
    destinationLon?: number;
    destinationBuilding?: string;
    destinationFloor?: string;
    destinationLandmark?: string;
    bookingType: BookingType;
    multiplier: number;
  }) => void | Promise<void>;
  onClose: () => void;
}) {
  const seeded = hasMapCoords(initialLocation);
  const [deliverable, setDeliverable] = useState<"reel" | "bundle">("reel");
  const [date, setDate] = useState(bookingType === "instant" ? "Today" : "28 Jun");
  const [location, setLocation] = useState(
    initialLocation?.formattedAddress ||
      initialLocation?.label ||
      creator.city ||
      "Choose meet-up spot",
  );
  const [destinationLat, setDestinationLat] = useState<number | undefined>(
    seeded ? initialLocation!.lat : undefined,
  );
  const [destinationLon, setDestinationLon] = useState<number | undefined>(
    seeded ? initialLocation!.lon : undefined,
  );
  const [placeQuery, setPlaceQuery] = useState(
    initialLocation?.label || initialLocation?.formattedAddress || "",
  );
  const [places, setPlaces] = useState<PlaceResult[]>([]);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [buildingName, setBuildingName] = useState(initialLocation?.buildingName || "");
  const [floor, setFloor] = useState(initialLocation?.floor || "");
  const [landmark, setLandmark] = useState(initialLocation?.landmark || "");

  const multiplier = deliverable === "bundle" ? 1.5 : 1;
  const subtotal = Math.round(creator.priceValue * multiplier);
  const fee = Math.round(subtotal * PLATFORM_FEE_RATE);
  const total = subtotal + fee;
  const deliverableTitle = deliverable === "reel" ? "Instagram Reel" : "Reel + 3 Stories";
  const pinConfirmed =
    typeof destinationLat === "number" && typeof destinationLon === "number";

  useEffect(() => {
    const q = placeQuery.trim();
    if (q.length < 2 || !placeOpen) {
      if (!placeOpen) setPlaces([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void api
        .searchPlaces(q)
        .then((data) => setPlaces(data.places || []))
        .catch(() => setPlaces([]));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [placeQuery, placeOpen]);

  const pickPlace = (place: PlaceResult) => {
    setLocation(place.label);
    setPlaceQuery(place.city || place.label);
    setDestinationLat(place.lat);
    setDestinationLon(place.lon);
    setPlaceOpen(false);
    setError("");
  };

  const useMyLocation = async () => {
    setLocating(true);
    setError("");
    try {
      const point = await getCurrentPosition();
      const { place } = await api.reversePlace(point.lat, point.lon);
      setLocation(place.label);
      setPlaceQuery(place.city || place.label);
      setDestinationLat(place.lat);
      setDestinationLon(place.lon);
      setPlaceOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read your location");
    } finally {
      setLocating(false);
    }
  };

  if (successId) {
    return (
      <div className="sheet-layer">
        <div className="bottom-sheet booking-success">
          <div className="success-check">
            <Icon name="check" size={30} />
          </div>
          <h2>Request sent</h2>
          <p>
            {creator.name.split(" ")[0]} has 24 hours to respond. We’ll notify you when the status
            changes.
          </p>
          <div>
            <span>BOOKING ID</span>
            <strong>#{successId}</strong>
          </div>
          <button className="apply-button" type="button" onClick={onClose}>
            View booking
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet booking-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span>BOOK CREATOR · 1 OF 3</span>
            <h2>Build your booking</h2>
          </div>
          <button type="button" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div className="book-person">
          <img src={creator.image} alt="" />
          <p>
            <strong>{creator.name}</strong>
            <small>
              {creator.handle}
              {bookingType === "instant" ? " · Instant" : " · Scheduled"}
            </small>
          </p>
          <span>
            <Icon name="star" fill size={12} />
            4.9
          </span>
        </div>
        <label>SELECT DELIVERABLE</label>
        <button
          type="button"
          className={`deliverable ${deliverable === "reel" ? "active" : ""}`}
          onClick={() => setDeliverable("reel")}
        >
          <i />
          <p>
            <strong>Instagram Reel</strong>
            <small>Up to 60 sec · 1 revision</small>
          </p>
          <b>{formatInr(Math.round(creator.priceValue))}</b>
        </button>
        <button
          type="button"
          className={`deliverable ${deliverable === "bundle" ? "active" : ""}`}
          onClick={() => setDeliverable("bundle")}
        >
          <i />
          <p>
            <strong>Reel + 3 Stories</strong>
            <small>Campaign bundle · 1 revision</small>
          </p>
          <b>{formatInr(Math.round(creator.priceValue * 1.5))}</b>
        </button>
        <div className="date-location">
          <button
            type="button"
            onClick={() =>
              setDate((current) =>
                bookingType === "instant"
                  ? "Today"
                  : current === "28 Jun"
                    ? "2 Jul"
                    : "28 Jun",
              )
            }
          >
            <span>CAMPAIGN DATE</span>
            <strong>
              <Icon name="calendar" size={15} />
              {date}
            </strong>
          </button>
          <button type="button" className="booking-map-field" onClick={() => setPickerOpen(true)}>
            <span>LOCATION</span>
            <strong>
              <Icon name="pin" size={15} />
              {pinConfirmed ? location.split(",")[0] : "Choose on map"}
            </strong>
            <small>
              {pinConfirmed
                ? location
                : "Pin a meet-up spot so live tracking can start after accept."}
            </small>
          </button>
        </div>

        <label className="booking-location-field">
          <span>SEARCH PLACE</span>
          <div className="booking-location-input">
            <Icon name="search" size={14} />
            <input
              value={placeQuery}
              onChange={(e) => {
                setPlaceQuery(e.target.value);
                setPlaceOpen(true);
              }}
              onFocus={() => setPlaceOpen(true)}
              placeholder="Area, landmark, or address"
              autoComplete="off"
            />
            <button type="button" onClick={() => setPickerOpen(true)}>
              Map
            </button>
          </div>
        </label>

        <div className="booking-location-actions">
          <button type="button" onClick={() => void useMyLocation()} disabled={locating}>
            {locating ? "Locating…" : "Use current location"}
          </button>
          <button type="button" onClick={() => setPickerOpen(true)}>
            Open map
          </button>
        </div>
        {placeOpen && places.length > 0 ? (
          <ul className="booking-place-results">
            {places.map((place) => (
              <li key={`${place.id}-${place.lat}`}>
                <button type="button" onClick={() => pickPlace(place)}>
                  <strong>{place.city || place.label.split(",")[0]}</strong>
                  <small>{place.label}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {pinConfirmed && (buildingName || floor || landmark) ? (
          <p className="maps-picker-hint">
            {[buildingName, floor && `Floor ${floor}`, landmark && `Near ${landmark}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : null}

        <div className="booking-total">
          <span>
            Estimated total <small>Includes {formatInr(fee)} platform fee</small>
          </span>
          <strong>{formatInr(total)}</strong>
        </div>
        {error ? <p className="booking-error">{error}</p> : null}
        <button
          className="apply-button"
          type="button"
          disabled={submitting}
          onClick={async () => {
            if (!pinConfirmed) {
              setError("Confirm a meet-up pin on the map before sending the request.");
              setPickerOpen(true);
              return;
            }
            setSubmitting(true);
            setError("");
            try {
              await onSuccess({
                deliverable: deliverableTitle,
                price: total,
                date,
                location,
                destinationLat,
                destinationLon,
                destinationBuilding: buildingName || undefined,
                destinationFloor: floor || undefined,
                destinationLandmark: landmark || undefined,
                bookingType,
                multiplier,
              });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not send booking");
            } finally {
              setSubmitting(false);
            }
          }}
        >
          {submitting ? "Sending…" : "Send booking request"}{" "}
          {!submitting && <Icon name="arrow" size={16} />}
        </button>
        <p className="booking-note">
          <Icon name="shield" size={13} /> No charge until {creator.name.split(" ")[0]} accepts
        </p>
      </div>

      {pickerOpen && (
        <LocationPickerScreen
          title="Collaboration location"
          subtitle="Pin the meet-up spot for this booking."
          initial={
            pinConfirmed
              ? {
                  lat: destinationLat,
                  lon: destinationLon,
                  label: location,
                  formattedAddress: location,
                  buildingName,
                  floor,
                  landmark,
                }
              : {
                  label: location !== "Choose meet-up spot" ? location : undefined,
                  formattedAddress: location !== "Choose meet-up spot" ? location : undefined,
                  buildingName,
                  floor,
                  landmark,
                }
          }
          onClose={() => setPickerOpen(false)}
          onConfirm={(loc) => {
            setLocation(loc.formattedAddress);
            setPlaceQuery(loc.label);
            setDestinationLat(loc.lat);
            setDestinationLon(loc.lon);
            setBuildingName(loc.buildingName || "");
            setFloor(loc.floor || "");
            setLandmark(loc.landmark || "");
            setPlaceOpen(false);
            setError("");
            setPickerOpen(false);
          }}
        />
      )}
    </div>
  );
}
