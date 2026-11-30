import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { getCurrentPosition } from "../../lib/geo";
import { Icon } from "../../lib/icons";
import { InteractiveMap } from "./InteractiveMap";
import { useDebouncedPlaces } from "./useDebouncedPlaces";
import {
  DEFAULT_MAP_CENTER,
  hasMapCoords,
  type ConfirmedLocation,
  type SavedAddress,
} from "./types";

const SAVED_KEY = "orbitly.savedAddresses";

function loadSaved(): SavedAddress[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    return raw ? (JSON.parse(raw) as SavedAddress[]) : [];
  } catch {
    return [];
  }
}

function persistSaved(list: SavedAddress[]) {
  localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 12)));
}

export function LocationPickerScreen({
  title = "Select location",
  subtitle = "Search, drop a pin, or use your current location.",
  initial,
  onConfirm,
  onClose,
}: {
  title?: string;
  subtitle?: string;
  initial?: Partial<ConfirmedLocation> | null;
  onConfirm: (location: ConfirmedLocation) => void;
  onClose: () => void;
}) {
  const seeded = hasMapCoords(initial);
  const [query, setQuery] = useState(initial?.label || initial?.formattedAddress || "");
  const [lat, setLat] = useState(seeded ? initial!.lat : DEFAULT_MAP_CENTER.lat);
  const [lon, setLon] = useState(seeded ? initial!.lon : DEFAULT_MAP_CENTER.lon);
  const [label, setLabel] = useState(
    initial?.formattedAddress || initial?.label || (seeded ? "" : "Finding your location…"),
  );
  const [buildingName, setBuildingName] = useState(initial?.buildingName || "");
  const [floor, setFloor] = useState(initial?.floor || "");
  const [landmark, setLandmark] = useState(initial?.landmark || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<SavedAddress[]>(() => loadSaved());
  const [showResults, setShowResults] = useState(false);
  const [pinReady, setPinReady] = useState(seeded);
  const { results, loading, error: searchError } = useDebouncedPlaces(query);

  const reverse = useCallback(async (nextLat: number, nextLon: number) => {
    try {
      const data = await api.reversePlace(nextLat, nextLon);
      setLabel(data.place.label);
      setQuery(data.place.label);
      setPinReady(true);
      return data.place;
    } catch {
      const fallback = `${nextLat.toFixed(5)}, ${nextLon.toFixed(5)}`;
      setLabel(fallback);
      setPinReady(true);
      return null;
    }
  }, []);

  useEffect(() => {
    if (seeded) return;
    let cancelled = false;
    void (async () => {
      try {
        const pos = await getCurrentPosition();
        if (cancelled) return;
        setLat(pos.lat);
        setLon(pos.lon);
        await reverse(pos.lat, pos.lon);
      } catch {
        if (!cancelled) {
          setLabel(initial?.label || initial?.formattedAddress || "Drop a pin or search");
          setPinReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seeded, initial?.label, initial?.formattedAddress, reverse]);

  const markers = useMemo(
    () => [{ lat, lon, draggable: true, color: "#1c1f1c" }],
    [lat, lon],
  );

  const useCurrent = async () => {
    setBusy(true);
    setError("");
    try {
      const pos = await getCurrentPosition();
      setLat(pos.lat);
      setLon(pos.lon);
      await reverse(pos.lat, pos.lon);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read location");
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!pinReady) {
      setError("Wait for the map pin to settle, or search for an address.");
      return;
    }
    const location: ConfirmedLocation = {
      lat,
      lon,
      label: buildingName.trim() || label,
      formattedAddress: label,
      buildingName: buildingName.trim() || undefined,
      floor: floor.trim() || undefined,
      landmark: landmark.trim() || undefined,
      city: initial?.city,
    };
    const entry: SavedAddress = {
      ...location,
      id: `addr-${Date.now()}`,
      name: location.label,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...saved.filter((s) => s.formattedAddress !== location.formattedAddress)];
    persistSaved(next);
    setSaved(next);
    onConfirm(location);
  };

  return (
    <div className="preference-layer maps-picker-layer" role="dialog" aria-modal="true">
      <div className="preference-sheet maps-picker-sheet">
        <div className="preference-handle" />
        <header>
          <div>
            <span>LOCATION</span>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={17} />
          </button>
        </header>

        <label className="preference-field">
          <span>SEARCH ADDRESS</span>
          <div className="maps-inline-search">
            <Icon name="search" size={15} />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowResults(true);
              }}
              onFocus={() => setShowResults(true)}
              placeholder="Area, landmark, or shop"
              autoComplete="off"
            />
            <button type="button" disabled={busy} onClick={() => void useCurrent()}>
              {busy ? "…" : "GPS"}
            </button>
          </div>
        </label>

        {loading && showResults && <p className="maps-picker-hint">Searching…</p>}
        {showResults && searchError ? <p className="flow-error">{searchError}</p> : null}
        {showResults && results.length > 0 && (
          <ul className="maps-picker-results">
            {results.slice(0, 5).map((place) => (
              <li key={String(place.id)}>
                <button
                  type="button"
                  onClick={() => {
                    setLat(place.lat);
                    setLon(place.lon);
                    setLabel(place.label);
                    setQuery(place.label);
                    setShowResults(false);
                    setPinReady(true);
                  }}
                >
                  <Icon name="pin" size={13} />
                  <span>
                    <strong>{place.city || place.label.split(",")[0]}</strong>
                    <small>{place.label}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <InteractiveMap
          className="maps-picker-map"
          center={{ lat, lon }}
          markers={markers}
          onPinMove={(point) => {
            setLat(point.lat);
            setLon(point.lon);
            void reverse(point.lat, point.lon);
          }}
        />

        <div className="maps-picker-details">
          <label className="preference-field">
            <span>
              BUILDING / SHOP <b>Optional</b>
            </span>
            <input
              value={buildingName}
              onChange={(e) => setBuildingName(e.target.value)}
              placeholder="Store or building name"
            />
          </label>
          <div className="maps-picker-two">
            <label className="preference-field">
              <span>FLOOR</span>
              <input value={floor} onChange={(e) => setFloor(e.target.value)} placeholder="e.g. 2" />
            </label>
            <label className="preference-field">
              <span>LANDMARK</span>
              <input
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Near…"
              />
            </label>
          </div>
          <label className="preference-field">
            <span>COMPLETE ADDRESS</span>
            <textarea value={label} onChange={(e) => setLabel(e.target.value)} rows={2} />
          </label>
        </div>

        {saved.length > 0 && (
          <div className="maps-saved-row">
            <span>SAVED ADDRESSES</span>
            <div className="compact-chips">
              {saved.slice(0, 4).map((addr) => (
                <button
                  key={addr.id}
                  type="button"
                  onClick={() => {
                    setLat(addr.lat);
                    setLon(addr.lon);
                    setLabel(addr.formattedAddress);
                    setBuildingName(addr.buildingName || "");
                    setFloor(addr.floor || "");
                    setLandmark(addr.landmark || "");
                    setQuery(addr.formattedAddress);
                    setPinReady(true);
                  }}
                >
                  {addr.name.split(",")[0]}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <p className="flow-error">{error}</p>}

        <footer className="preference-actions">
          <button type="button" className="smart-defaults" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="apply-preferences" onClick={confirm} disabled={!pinReady}>
            Confirm location <Icon name="check" size={15} />
          </button>
        </footer>
      </div>
    </div>
  );
}
