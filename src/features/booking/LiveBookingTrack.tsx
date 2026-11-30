import { useEffect, useMemo, useState } from "react";
import { LiveMap } from "../../components/maps/LiveMap";
import { api } from "../../lib/api";
import { getCurrentPosition, watchPosition } from "../../lib/geo";
import { Icon } from "../../lib/icons";
import {
  appleMapsUrl,
  decodePolyline,
  googleMapsDirectionsUrl,
  googleMapsNavUrl,
  googleMapsSearchUrl,
  markersFromBooking,
} from "../../lib/maps";
import { estimateEtaMinutes, formatDistanceKm, haversineKm } from "../maps";
import type { Booking, BookingLocationPoint, BookingRoute } from "../../types";

const ACTIVE = ["accepted", "on_the_way", "nearby", "arrived", "in_progress"] as const;

export function LiveBookingTrack({
  booking,
  role,
  onStarted,
  onChat,
}: {
  booking: Booking;
  role: "brand" | "creator";
  onStarted?: () => void;
  onChat?: (threadId: string) => void;
}) {
  const [pin, setPin] = useState(booking.startOtpCode || "");
  const [otpDraft, setOtpDraft] = useState("");
  const [lastLocation, setLastLocation] = useState<BookingLocationPoint | null>(
    booking.lastLocation || null,
  );
  const [destination, setDestination] = useState<{ lat: number; lon: number } | null>(
    typeof booking.destinationLat === "number" && typeof booking.destinationLon === "number"
      ? { lat: booking.destinationLat, lon: booking.destinationLon }
      : null,
  );
  const [route, setRoute] = useState<BookingRoute | null>(null);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState(booking.status);
  const [threadId, setThreadId] = useState(booking.threadId || "");

  const refresh = async () => {
    try {
      const data = await api.bookingTracking(booking.id);
      setStatus(data.booking.status);
      setLastLocation(data.tracking.lastLocation);
      setRoute(data.tracking.route || null);
      if (data.booking.threadId) setThreadId(data.booking.threadId);
      if (
        typeof data.booking.destinationLat === "number" &&
        typeof data.booking.destinationLon === "number"
      ) {
        setDestination({
          lat: data.booking.destinationLat,
          lon: data.booking.destinationLon,
        });
      } else if (!destination && booking.location) {
        try {
          const geo = await api.geocodePlace(booking.location);
          setDestination({ lat: geo.place.lat, lon: geo.place.lon });
        } catch {
          /* keep empty destination */
        }
      }
      if (role === "brand" && data.tracking.startOtpCode) {
        setPin(data.tracking.startOtpCode);
      }
    } catch {
      /* keep last known */
    }
  };

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(id);
  }, [booking.id, role]);

  useEffect(() => {
    if (role !== "creator") return;
    if (!["on_the_way", "nearby"].includes(status)) return;

    setSharing(true);
    setGeoError("");
    const stop = watchPosition(
      (point) => {
        setLastLocation({
          lat: point.lat,
          lon: point.lon,
          at: new Date().toISOString(),
          byRole: "creator",
        });
        void api
          .pingBookingLocation(booking.id, point.lat, point.lon, point.accuracy)
          .then((res) => {
            setLastLocation(res.point);
            if (res.route) setRoute(res.route);
            if (res.booking?.status) setStatus(res.booking.status);
          })
          .catch(() => {});
      },
      (message) => {
        setSharing(false);
        setGeoError(message);
      },
    );
    return () => stop();
  }, [booking.id, role, status]);

  const markers = useMemo(
    () =>
      markersFromBooking({
        lastLocation,
        destinationLat: destination?.lat,
        destinationLon: destination?.lon,
      }),
    [lastLocation, destination],
  );

  const path = useMemo(
    () => (route?.polyline ? decodePolyline(route.polyline) : undefined),
    [route?.polyline],
  );

  const fallbackRoute = useMemo(() => {
    if (route?.distanceText || route?.durationText) return null;
    if (!lastLocation || !destination) return null;
    const km = haversineKm(lastLocation, destination);
    return {
      distanceText: formatDistanceKm(km),
      durationText: `${estimateEtaMinutes(km)} min`,
    };
  }, [route, lastLocation, destination]);

  const startJourney = async () => {
    setBusy(true);
    setError("");
    try {
      const point = await getCurrentPosition();
      const res = await api.startBookingJourney(booking.id, {
        lat: point.lat,
        lon: point.lon,
      });
      setStatus(res.booking.status);
      if (res.route) setRoute(res.route);
      setLastLocation({
        lat: point.lat,
        lon: point.lon,
        at: new Date().toISOString(),
        byRole: "creator",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start journey");
    } finally {
      setBusy(false);
    }
  };

  const confirmArrival = async (manual = false) => {
    setBusy(true);
    setError("");
    try {
      let body: { lat?: number; lon?: number; manual?: boolean } = { manual };
      if (!manual) {
        const point = await getCurrentPosition();
        body = { lat: point.lat, lon: point.lon, manual: false };
      }
      const res = await api.confirmBookingArrival(booking.id, body);
      setStatus(res.booking.status);
      void refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm arrival");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError("");
    try {
      await api.verifyBookingStart(booking.id, otpDraft.trim());
      setStatus("in_progress");
      setOtpDraft("");
      onStarted?.();
      void refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid PIN");
    } finally {
      setBusy(false);
    }
  };

  if (!ACTIVE.includes(status as (typeof ACTIVE)[number])) return null;

  const openTarget = lastLocation || destination;
  const journeyActive = ["on_the_way", "nearby"].includes(status);
  const showDirections = journeyActive && Boolean(route || (lastLocation && destination));
  const navHref =
    lastLocation && destination
      ? googleMapsNavUrl(lastLocation.lat, lastLocation.lon, destination.lat, destination.lon)
      : openTarget
        ? googleMapsDirectionsUrl(openTarget.lat, openTarget.lon, booking.location)
        : null;

  const statusLabel =
    status === "in_progress"
      ? "IN PROGRESS · COLLABORATION STARTED"
      : status === "arrived"
        ? "ARRIVED · AWAITING START PIN"
        : status === "nearby"
          ? "NEARBY · APPROACHING DESTINATION"
          : status === "on_the_way"
            ? "ON THE WAY · LIVE TRACKING"
            : "ACCEPTED · READY TO TRAVEL";

  return (
    <section className="live-track-card" aria-label="Live booking tracking">
      <header className="live-track-head">
        <div>
          <small>{statusLabel}</small>
          <strong>
            {role === "brand"
              ? booking.creatorName || "Creator"
              : booking.brandName || "Brand"}{" "}
            · {booking.deliverable}
          </strong>
        </div>
        <div className="live-track-head-actions">
          {sharing && role === "creator" ? (
            <span className="live-track-pill">Sharing location</span>
          ) : null}
          {journeyActive && lastLocation ? (
            <span className="live-track-pill live-track-pill-live">Live</span>
          ) : null}
          {threadId && onChat ? (
            <button type="button" className="live-track-chat" onClick={() => onChat(threadId)}>
              <Icon name="message" size={14} /> Chat
            </button>
          ) : null}
        </div>
      </header>

      {role === "brand" && ["accepted", "on_the_way", "nearby", "arrived"].includes(status) ? (
        <div className="live-track-pin">
          <span>Start PIN</span>
          <strong>{pin || "······"}</strong>
          <small>
            {status === "arrived"
              ? "Creator has arrived — share this PIN to start."
              : "Share this with the creator when they arrive."}
          </small>
        </div>
      ) : null}

      {role === "creator" && status === "accepted" ? (
        <div className="live-track-otp">
          <p className="maps-picker-hint">Start travelling when you’re ready for this booking.</p>
          <button
            type="button"
            className="live-track-action"
            disabled={busy}
            onClick={() => void startJourney()}
          >
            {busy ? "Starting…" : "Start journey"}
          </button>
          {error ? <p className="booking-error">{error}</p> : null}
        </div>
      ) : null}

      {role === "creator" && ["on_the_way", "nearby"].includes(status) ? (
        <div className="live-track-otp">
          <button
            type="button"
            className="live-track-action"
            disabled={busy}
            onClick={() => void confirmArrival(status === "nearby" ? false : true)}
          >
            {busy ? "…" : status === "nearby" ? "I've arrived" : "Confirm arrival"}
          </button>
          {status !== "nearby" ? (
            <button
              type="button"
              className="live-track-chat"
              disabled={busy}
              onClick={() => void confirmArrival(true)}
            >
              Manual arrival
            </button>
          ) : null}
          {error ? <p className="booking-error">{error}</p> : null}
        </div>
      ) : null}

      {role === "creator" && status === "arrived" ? (
        <div className="live-track-otp">
          <label htmlFor={`otp-${booking.id}`}>Enter start PIN from brand</label>
          <div className="live-track-otp-row">
            <input
              id={`otp-${booking.id}`}
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="6-digit PIN"
              value={otpDraft}
              onChange={(e) => setOtpDraft(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            <button type="button" disabled={busy || otpDraft.length < 4} onClick={() => void verify()}>
              {busy ? "…" : "Start"}
            </button>
          </div>
          {error ? <p className="booking-error">{error}</p> : null}
        </div>
      ) : null}

      {showDirections ? (
        <div className="live-track-route" aria-live="polite">
          <div>
            <span>Distance</span>
            <strong>{route?.distanceText || fallbackRoute?.distanceText || "—"}</strong>
          </div>
          <div>
            <span>ETA</span>
            <strong>{route?.durationText || fallbackRoute?.durationText || "—"}</strong>
          </div>
          {navHref ? (
            <a className="live-track-route-nav" href={navHref} target="_blank" rel="noreferrer">
              Start navigation
            </a>
          ) : null}
        </div>
      ) : null}

      <div className="live-track-map">
        {markers.length ? (
          <LiveMap markers={markers} path={showDirections ? path : undefined} />
        ) : (
          <div className="live-track-map-empty">
            <Icon name="pin" size={18} />
            <p>
              {role === "creator"
                ? geoError || "Allow location access to share your live map with the brand."
                : "Waiting for destination / creator location…"}
            </p>
          </div>
        )}
      </div>

      <footer className="live-track-footer">
        <p>
          <Icon name="pin" size={13} /> {booking.location}
          {lastLocation && journeyActive
            ? ` · Live ${lastLocation.lat.toFixed(4)}, ${lastLocation.lon.toFixed(4)}`
            : ""}
        </p>
        {geoError && role === "creator" ? <p className="booking-error">{geoError}</p> : null}
        <div className="live-track-links">
          {navHref ? (
            <a href={navHref} target="_blank" rel="noreferrer">
              Google Maps
            </a>
          ) : null}
          {openTarget ? (
            <a
              href={appleMapsUrl(openTarget.lat, openTarget.lon, booking.location)}
              target="_blank"
              rel="noreferrer"
            >
              Apple Maps
            </a>
          ) : null}
          {booking.location ? (
            <a href={googleMapsSearchUrl(booking.location)} target="_blank" rel="noreferrer">
              Destination
            </a>
          ) : null}
        </div>
      </footer>
    </section>
  );
}
