import { useEffect, useRef, useState } from "react";
import { createAppMap, type AppMap, type MapMarker } from "../../lib/maps/appMap";
import { currentMapTheme } from "../../lib/maps/mapConfig";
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
  // The trip opens once the details are confirmed and the token is paid.
  if (booking.confirm && !booking.confirm.paidAt) return null;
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

const CAMERA_SVG =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.3" r="3.4"/></svg>';
const CHECK_SVG =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/** iOS-style map pin: a round balloon with an icon, a short stem and a soft ground shadow. Bottom = the spot. */
function pinElement() {
  const el = document.createElement("div");
  el.className = "apin";
  el.innerHTML = `<span class="apin-shadow"></span><span class="apin-body"><span class="apin-head">${CAMERA_SVG}</span><span class="apin-stem"></span></span><span class="apin-label">Shoot spot</span>`;
  return el;
}

function setPinArrived(el: HTMLElement, arrived: boolean, name: string) {
  if (el.classList.contains("arrived") === arrived) return;
  el.classList.toggle("arrived", arrived);
  el.querySelector(".apin-head")!.innerHTML = arrived ? CHECK_SVG : CAMERA_SVG;
  el.querySelector(".apin-label")!.textContent = arrived ? `${name} is here` : "Shoot spot";
}

/** iOS "you are here" dot: white ring, blue core, slow breathing halo. */
function meElement() {
  const el = document.createElement("div");
  el.className = "adot";
  el.innerHTML = '<i class="adot-halo"></i><span class="adot-core"></span>';
  return el;
}

function BrandTrip({ booking }: { booking: Booking }) {
  const j = booking.journey;
  const name = (booking.creatorName || "The creator").split(" ")[0];
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<AppMap | null>(null);
  const dot = useRef<MapMarker | null>(null);
  const pin = useRef<HTMLElement | null>(null);
  const fitted = useRef(false);
  const [ready, setReady] = useState(false);
  const [road, setRoad] = useState<{ lat: number; lon: number }[] | null>(null);
  const [, tick] = useState(0);
  const geo = booking.geo!;
  const live = j?.last;
  const started = Boolean(j?.startedAt);
  const arrived = Boolean(j?.arrivedAt);
  const stage = arrived ? 2 : started ? 1 : 0;

  // "Updated 20s ago" keeps counting between polls.
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 5000);
    return () => window.clearInterval(t);
  }, []);

  // Vector map (OpenStreetMap data drawn by MapLibre). It shows the shoot spot from the moment the
  // booking is accepted; the creator's dot and route appear once they start the trip.
  useEffect(() => {
    if (!box.current) return;
    let alive = true;
    let made: AppMap | null = null;
    void createAppMap(box.current, { center: geo, zoom: 15, interactive: true, theme: currentMapTheme() }).then((m) => {
      if (!alive) return m.destroy();
      made = m;
      pin.current = pinElement();
      m.addMarker(pin.current, "bottom", geo);
      map.current = m;
      setReady(true);
    });
    return () => {
      alive = false;
      made?.destroy();
      map.current = null;
      dot.current = null;
      fitted.current = false;
      setReady(false);
    };
  }, [geo.lat, geo.lon]);

  // The real road route (like a ride app), refreshed as the creator moves. Until it loads, a dashed line.
  useEffect(() => {
    if (!started || arrived || !live) {
      setRoad(null);
      return;
    }
    let alive = true;
    api
      .journeyRoute(booking.id)
      .then(({ coordinates }) => alive && setRoad(coordinates.length > 1 ? coordinates.map(([lon, lat]) => ({ lat, lon })) : null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [booking.id, started, arrived, live?.lat, live?.lon]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (pin.current) setPinArrived(pin.current, arrived, name);
    if (!live || !started) return;
    const at = { lat: live.lat, lon: live.lon };
    // Once they've arrived the pin says so; the blue dot would only sit on top of it.
    if (arrived) {
      dot.current?.remove();
      dot.current = null;
    } else if (dot.current) dot.current.setPosition(at);
    else dot.current = m.addMarker(meElement(), "center", at);
    m.setRoute(arrived ? null : road ? [at, ...road, geo] : [at, geo], !road);
    // Room for the status chip and the pin balloon above its point.
    const pad = { top: 100, bottom: 36, left: 48, right: 48 };
    m.fitPoints(arrived ? [geo] : [at, ...(road ?? []), geo], pad, { animate: fitted.current, maxZoom: 16.5 });
    fitted.current = true;
  }, [ready, live?.lat, live?.lon, live, geo, started, arrived, name, road]);

  const chip = arrived
    ? { tone: "ok", icon: "check" as const, text: `${name} has arrived` }
    : started
      ? { tone: "go", icon: "pin" as const, text: live ? `On the way · ${ago(live.at)}` : "On the way · locating…" }
      : { tone: "idle", icon: "clock" as const, text: `${name} hasn't started the trip` };

  return (
    <div className={`trip2 s${stage}`}>
      <ol className="trip2-steps" aria-label="Trip progress">
        {["Not started", "On the way", "Arrived"].map((label, i) => (
          <li key={label} className={i < stage ? "done" : i === stage ? "now" : ""}>
            <i />
            <span>{label}</span>
          </li>
        ))}
      </ol>
      <div className="trip-map-wrap">
        <div ref={box} className="trip-map" role="img" aria-label={`Map showing ${started ? `${name} and ` : ""}the shoot spot`} />
        <span className={`trip2-chip ${chip.tone}`} key={chip.tone}>
          <Icon name={chip.icon} size={12} />
          {chip.text}
        </span>
        <small className="trip-map-credit">© OpenStreetMap</small>
      </div>
      <div className="trip-stats">
        {started ? (
          <>
            <span>
              <small>DISTANCE</small>
              <b>{arrived ? "At your spot" : fmtDistance(j?.distanceM)}</b>
            </span>
            <span>
              <small>ARRIVES IN</small>
              <b>{arrived ? "Now" : fmtEta(j?.etaMin)}</b>
            </span>
          </>
        ) : (
          <span className="trip2-wait">
            <small>NEXT</small>
            <b>You'll see {name} live once they tap Start trip</b>
          </span>
        )}
      </div>
    </div>
  );
}
