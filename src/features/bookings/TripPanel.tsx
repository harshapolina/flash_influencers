import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { Booking } from "../../types";
import { isRemoteBooking } from "./ShootPanel";
import "./bookings.css";

type Role = "brand" | "creator";

/** Send a point at most this often, unless the creator has moved further than MIN_MOVE_M. */
const PING_EVERY_MS = 15_000;
const MIN_MOVE_M = 30;

const fmtDistance = (m?: number) => (m == null ? "—" : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`);
const fmtEta = (min?: number) => (min == null ? "—" : min <= 0 ? "Here" : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);

function ago(iso?: string) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 10 ? "just now" : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
}

function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/**
 * The creator's trip to the shoot spot. The creator starts the trip and shares live GPS while this is
 * open; the brand sees them on a map with distance and ETA, and both get a note on arrival.
 */
export function TripPanel({ booking, role, onBooking }: { booking: Booking; role: Role; onBooking: (b: Booking) => void }) {
  if (booking.status !== "accepted" || isRemoteBooking(booking) || !booking.geo) return null;
  return role === "creator" ? <CreatorTrip booking={booking} onBooking={onBooking} /> : <BrandTrip booking={booking} />;
}

function CreatorTrip({ booking, onBooking }: { booking: Booking; onBooking: (b: Booking) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);
  const last = useRef<{ lat: number; lon: number; at: number } | null>(null);
  const onBookingRef = useRef(onBooking);
  onBookingRef.current = onBooking;
  const j = booking.journey;
  const started = Boolean(j?.startedAt);
  const arrived = Boolean(j?.arrivedAt);

  // While the trip is on and this screen is open, share the position.
  useEffect(() => {
    if (!started || arrived || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setSharing(true);
        const point = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        const prev = last.current;
        const now = Date.now();
        if (prev && now - prev.at < PING_EVERY_MS && metres(prev, point) < MIN_MOVE_M) return;
        last.current = { ...point, at: now };
        api
          .bookingAction(booking.id, "journey/ping", { ...point, accuracy: Math.round(pos.coords.accuracy || 0) })
          .then(({ booking: b }) => onBookingRef.current(b))
          .catch(() => {});
      },
      () => {
        setSharing(false);
        setError("Turn on location so the brand can see you're on the way.");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [booking.id, started, arrived]);

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      onBooking((await api.bookingAction(booking.id, "journey/start")).booking);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the trip");
    } finally {
      setBusy(false);
    }
  };

  if (arrived)
    return (
      <div className="trip-card arrived">
        <span className="trip-dot ok">
          <Icon name="check" size={13} />
        </span>
        <p>
          <strong>You've arrived</strong>
          <small>Swap start codes with the brand to begin the shoot.</small>
        </p>
      </div>
    );

  if (!started)
    return (
      <div className="trip-card">
        <span className="trip-dot">
          <Icon name="pin" size={13} />
        </span>
        <p>
          <strong>Heading out?</strong>
          <small>Start the trip so the brand can follow you live and knows when you'll arrive.</small>
        </p>
        <button type="button" className="trip-go" disabled={busy} onClick={() => void start()}>
          {busy ? "Starting…" : "Start trip"}
        </button>
        {error ? <p className="booking-error trip-error">{error}</p> : null}
      </div>
    );

  return (
    <div className="trip-card live">
      <span className={`trip-dot pulse ${sharing ? "" : "idle"}`}>
        <Icon name="pin" size={13} />
      </span>
      <p>
        <strong>
          {fmtDistance(j?.distanceM)} away · {fmtEta(j?.etaMin)}
        </strong>
        <small>{sharing ? "Sharing your live location with the brand" : "Finding your location…"}</small>
      </p>
      {error ? <p className="booking-error trip-error">{error}</p> : null}
    </div>
  );
}

const pin = L.divIcon({
  className: "ob-map-pin",
  html: '<span class="ob-map-pin-head"></span><span class="ob-map-pin-tail"></span>',
  iconSize: [30, 42],
  iconAnchor: [15, 30],
});
const me = L.divIcon({ className: "trip-me", html: "<span></span>", iconSize: [22, 22], iconAnchor: [11, 11] });

function BrandTrip({ booking }: { booking: Booking }) {
  const j = booking.journey;
  const name = (booking.creatorName || "The creator").split(" ")[0];
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const dot = useRef<L.Marker | null>(null);
  const line = useRef<L.Polyline | null>(null);
  const fitted = useRef(false);
  const [, tick] = useState(0);
  const geo = booking.geo!;
  const live = j?.last;

  // "Updated 20s ago" keeps counting between polls.
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 5000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!box.current || !j?.startedAt) return;
    const m = L.map(box.current, { zoomControl: false, attributionControl: true }).setView([geo.lat, geo.lon], 15);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
    L.marker([geo.lat, geo.lon], { icon: pin, interactive: false }).addTo(m);
    m.attributionControl.setPrefix(false);
    map.current = m;
    const t = window.setTimeout(() => m.invalidateSize(), 300);
    return () => {
      window.clearTimeout(t);
      m.remove();
      map.current = null;
      dot.current = null;
      line.current = null;
      fitted.current = false;
    };
  }, [geo.lat, geo.lon, j?.startedAt]);

  useEffect(() => {
    const m = map.current;
    if (!m || !live) return;
    const at: L.LatLngExpression = [live.lat, live.lon];
    if (dot.current) dot.current.setLatLng(at);
    else dot.current = L.marker(at, { icon: me, interactive: false, zIndexOffset: 500 }).addTo(m);
    const path: L.LatLngExpression[] = [at, [geo.lat, geo.lon]];
    if (line.current) line.current.setLatLngs(path);
    else line.current = L.polyline(path, { color: "#278fc5", weight: 3, dashArray: "6 8", opacity: 0.8 }).addTo(m);
    if (!fitted.current) {
      m.fitBounds(L.latLngBounds(path), { padding: [36, 36], maxZoom: 16 });
      fitted.current = true;
    }
  }, [live?.lat, live?.lon, live, geo.lat, geo.lon]);

  if (!j?.startedAt)
    return (
      <div className="trip-card">
        <span className="trip-dot idle">
          <Icon name="clock" size={13} />
        </span>
        <p>
          <strong>{name} hasn't left yet</strong>
          <small>You'll see them on a live map as soon as they start the trip.</small>
        </p>
      </div>
    );

  return (
    <div className="trip-live">
      <div className="trip-live-head">
        <span className={`trip-dot ${j.arrivedAt ? "ok" : "pulse"}`}>
          <Icon name={j.arrivedAt ? "check" : "pin"} size={13} />
        </span>
        <p>
          <strong>{j.arrivedAt ? `${name} has arrived` : `${name} is on the way`}</strong>
          <small>{live ? `Updated ${ago(live.at)}` : "Waiting for the first location…"}</small>
        </p>
      </div>
      <div ref={box} className="trip-map" role="img" aria-label={`Map showing ${name} and the shoot spot`} />
      <div className="trip-stats">
        <span>
          <small>DISTANCE</small>
          <b>{j.arrivedAt ? "At the spot" : fmtDistance(j.distanceM)}</b>
        </span>
        <span>
          <small>ARRIVES IN</small>
          <b>{j.arrivedAt ? "Now" : fmtEta(j.etaMin)}</b>
        </span>
      </div>
    </div>
  );
}
