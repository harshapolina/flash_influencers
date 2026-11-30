import { useState } from "react";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { LocationPickerScreen } from "./LocationPickerScreen";
import { RadiusChips } from "./RadiusChips";
import { hasMapCoords, type ConfirmedLocation } from "./types";

export function CreatorLocationPanel({
  initialLabel,
  initialLat,
  initialLon,
  initialRadiusKm = 10,
  initialInstant = true,
  onUpdated,
}: {
  initialLabel?: string;
  initialLat?: number;
  initialLon?: number;
  initialRadiusKm?: number;
  initialInstant?: boolean;
  onUpdated?: () => void;
}) {
  const seeded = hasMapCoords({ lat: initialLat, lon: initialLon });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [location, setLocation] = useState<ConfirmedLocation | null>(
    seeded
      ? {
          lat: initialLat!,
          lon: initialLon!,
          label: initialLabel || "Operating area",
          formattedAddress: initialLabel || "Operating area",
        }
      : null,
  );
  const [pendingLabel, setPendingLabel] = useState(
    !seeded && initialLabel ? initialLabel : "",
  );
  const [radiusKm, setRadiusKm] = useState(initialRadiusKm);
  const [instant, setInstant] = useState(initialInstant);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const save = async (next?: {
    location?: ConfirmedLocation;
    radiusKm?: number;
    instant?: boolean;
  }) => {
    const loc = next?.location ?? location;
    if (!hasMapCoords(loc)) {
      setError("Select an operating location first");
      setPickerOpen(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.updateCreatorLocation({
        lat: loc.lat,
        lon: loc.lon,
        locationLabel: loc.formattedAddress,
        serviceRadiusKm: next?.radiusKm ?? radiusKm,
        instantAvailable: next?.instant ?? instant,
        available: next?.instant ?? instant,
      });
      setMessage("Saved");
      window.setTimeout(() => setMessage(""), 1800);
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save location");
    } finally {
      setBusy(false);
    }
  };

  const displayLabel = location?.label || pendingLabel || "Set location";

  return (
    <section className="maps-creator-panel">
      <div className="preference-field">
        <span>OPERATING LOCATION</span>
        <button type="button" className="maps-pref-hit" onClick={() => setPickerOpen(true)}>
          <Icon name="pin" size={15} />
          <strong>{displayLabel.split(",")[0]}</strong>
          <Icon name="chevron" size={12} />
        </button>
        <small className="maps-field-note">
          Brands see your area only — not your exact pin — until a booking is accepted.
        </small>
      </div>

      <div className="preference-field">
        <span>SERVICE RADIUS · {radiusKm} km</span>
        <RadiusChips
          value={radiusKm}
          onChange={(km) => {
            setRadiusKm(km);
            void save({ radiusKm: km });
          }}
        />
      </div>

      <button
        type="button"
        className="maps-instant-row"
        disabled={busy}
        onClick={() => {
          const value = !instant;
          setInstant(value);
          void save({ instant: value });
        }}
      >
        <span>
          <strong>Instant availability</strong>
          <small>{instant ? "Visible in Instant Search" : "Hidden from Instant Search"}</small>
        </span>
        <i className={instant ? "on" : ""}>
          <b />
        </i>
      </button>

      {message && <p className="maps-picker-hint">{message}</p>}
      {error && <p className="flow-error">{error}</p>}

      {pickerOpen && (
        <LocationPickerScreen
          title="Operating location"
          subtitle="Choose the area you usually work from."
          initial={
            location ||
            (pendingLabel
              ? { label: pendingLabel, formattedAddress: pendingLabel }
              : null)
          }
          onClose={() => setPickerOpen(false)}
          onConfirm={(loc) => {
            setLocation(loc);
            setPendingLabel("");
            setPickerOpen(false);
            void save({ location: loc });
          }}
        />
      )}
    </section>
  );
}
