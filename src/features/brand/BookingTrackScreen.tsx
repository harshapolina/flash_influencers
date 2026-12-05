import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, type BookingTrack } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import type { LatLon, MapMarker } from "../../lib/maps/appMap";
import { useVectorMap } from "../../lib/maps/useVectorMap";
import { googleMapsDirectionsUrl, googleMapsPlaceUrl } from "../../lib/maps/googleMapsLinks";
import { useChat } from "../chat/ChatProvider";

const POLL_MS = 8_000;
const GLIDE_MS = 1_400;
const STALE_MS = 2 * 60_000;
/** Where the sheet rests, as a fraction of the screen height from the top. */
const SHEET_REST = 0.56;

function timeLabel(date: Date) {
  return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function agoLabel(iso: string | null) {
  if (!iso) return "";
  const sec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (sec < 15) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  return min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
}

function stepTime(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Brand view: where the booked creator is, the route to the shoot and when they'll arrive. */
export function BookingTrackScreen({ bookingId, onClose }: { bookingId: string; onClose: () => void }) {
  const { openChat } = useChat();
  const [data, setData] = useState<BookingTrack | null>(null);
  const [error, setError] = useState("");
  const [, tick] = useState(0);
  const mapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Open with the sheet at rest (map visible), whatever the page did before.
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, []);
  const creatorMarker = useRef<MapMarker | null>(null);
  const destMarker = useRef<MapMarker | null>(null);
  const shown = useRef<{ lat: number; lon: number } | null>(null);
  const glide = useRef(0);
  const fitted = useRef(0);

  const firstCenter = data?.creatorLocation || data?.destination || { lat: 17.385, lon: 78.4867 };
  const map = useVectorMap(mapRef, { center: firstCenter, zoom: 12, interactive: true });

  // Poll the booking's live position. Paused while the tab is hidden; never overlapping.
  useEffect(() => {
    let alive = true;
    let busy = false;
    const load = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const next = await api.trackBooking(bookingId);
        if (alive) {
          setData(next);
          setError("");
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : "Couldn’t load tracking");
      } finally {
        busy = false;
      }
    };
    void load();
    const timer = window.setInterval(load, POLL_MS);
    const onVisible = () => !document.hidden && void load();
    document.addEventListener("visibilitychange", onVisible);
    const clock = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [bookingId]);

  // Route line: the road route when known, a dashed straight line until then.
  useEffect(() => {
    if (!map) return;
    const road = data?.route?.coordinates.map(([lon, lat]) => ({ lat, lon }));
    if (road?.length) {
      map.setRoute(road, false);
    } else if (data?.creatorLocation && data.destination) {
      map.setRoute([data.creatorLocation, data.destination], true);
    } else {
      map.setRoute(null, false);
    }
  }, [map, data?.route, data?.creatorLocation, data?.destination]);

  // Markers belong to one map instance; drop them when the map is rebuilt (e.g. a fallback).
  useEffect(() => {
    if (!map) return;
    return () => {
      cancelAnimationFrame(glide.current);
      creatorMarker.current?.remove();
      destMarker.current?.remove();
      creatorMarker.current = null;
      destMarker.current = null;
      fitted.current = 0;
    };
  }, [map]);

  // Markers: destination pin + creator photo that glides between updates.
  useEffect(() => {
    if (!map || !data) return;
    if (data.destination) {
      if (!destMarker.current) {
        const el = document.createElement("div");
        el.className = "track-dest-marker";
        el.innerHTML = '<span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/></svg></span>';
        destMarker.current = map.addMarker(el, "bottom", data.destination);
      } else {
        destMarker.current.setPosition(data.destination);
      }
    }
    const target = data.creatorLocation;
    if (!target) return;
    if (!creatorMarker.current) {
      const el = document.createElement("div");
      el.className = "track-creator-marker";
      const img = document.createElement("img");
      img.alt = "";
      img.src = data.creator?.image || "";
      el.append(document.createElement("i"), img);
      shown.current = { lat: target.lat, lon: target.lon };
      creatorMarker.current = map.addMarker(el, "center", target);
      return;
    }
    // Glide from where the marker is now to the new position (no jumps).
    const from = shown.current || target;
    const start = performance.now();
    cancelAnimationFrame(glide.current);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / GLIDE_MS);
      const e = 1 - (1 - t) ** 3;
      const pos = { lat: from.lat + (target.lat - from.lat) * e, lon: from.lon + (target.lon - from.lon) * e };
      shown.current = pos;
      creatorMarker.current?.setPosition(pos);
      if (t < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  }, [map, data]);

  // Frame the route: once on open, again when the road route first arrives, and on "Recenter".
  const frame = useCallback(
    (animate: boolean) => {
      if (!map || !data) return;
      const pts: LatLon[] = [
        ...(data.route?.coordinates.map(([lon, lat]) => ({ lat, lon })) || []),
        ...(data.creatorLocation ? [data.creatorLocation] : []),
        ...(data.destination ? [data.destination] : []),
      ];
      // Keep the route inside the part of the map the resting sheet leaves visible.
      const height = mapRef.current?.clientHeight || window.innerHeight;
      const bottom = Math.round(height * (1 - SHEET_REST) + 28);
      map.fitPoints(pts, { top: 100, bottom, left: 56, right: 56 }, { animate, maxZoom: 15 });
    },
    [map, data],
  );

  useEffect(() => {
    if (!map || !data) return;
    const level = data.route ? 2 : data.creatorLocation || data.destination ? 1 : 0;
    if (level <= fitted.current) return;
    fitted.current = level;
    frame(false);
  }, [map, data, frame]);

  const status = data?.booking.status;
  const eta = useMemo(() => {
    if (!data?.route) return null;
    const arrive = new Date(Date.now() + data.route.durationSeconds * 1000);
    const late = new Date(arrive.getTime() + 10 * 60_000);
    return { from: timeLabel(arrive), to: timeLabel(late), km: (data.route.distanceMeters / 1000).toFixed(1) };
    // Recomputed on each poll.
  }, [data]);
  const updatedAt = data?.creatorLocation?.updatedAt ?? null;
  const isStale = !updatedAt || Date.now() - Date.parse(updatedAt) > STALE_MS;
  const name = data?.creator?.name || "Creator";
  const first = name.split(" ")[0];

  const steps: { label: string; detail: string; done: boolean; current?: boolean }[] = [
    { label: "Booked", detail: stepTime(data?.booking.createdAt), done: true },
    {
      label: "Accepted",
      detail: status === "pending" ? "Waiting for the creator" : "",
      done: status === "accepted" || status === "in_progress" || status === "completed",
    },
    {
      label: "On the way",
      detail: status === "accepted" ? (isStale ? "Waiting for live location" : `Live · ${agoLabel(updatedAt)}`) : "",
      done: status === "in_progress" || status === "completed",
      current: status === "accepted" && !isStale,
    },
    {
      label: "Shoot started",
      detail: stepTime(data?.booking.startedAt) || (status === "accepted" ? "Starts with the OTP" : ""),
      done: status === "in_progress" || status === "completed",
    },
    { label: "Completed", detail: stepTime(data?.booking.completedAt), done: status === "completed" },
  ];

  const screen = (
    <div className="track-layer" role="dialog" aria-modal="true" aria-label={`Track ${name}`}>
      <div className="track-screen">
        <div className="track-map">
          <div className="track-map-canvas" ref={mapRef} />
          <div className="track-top">
            <StatusBar />
            <div className="track-bar">
              <button type="button" className="track-round" onClick={onClose} aria-label="Back">
                <Icon name="chevron" size={18} />
              </button>
              <strong>Track {first}</strong>
              <button type="button" className="track-round" onClick={() => frame(true)} aria-label="Recenter map">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 11 21 3l-8 18-2-8z" />
                </svg>
              </button>
            </div>
          </div>
          {map && <small className="track-credit">{map.attribution}</small>}
        </div>

        {/* The sheet scrolls up over a fixed map, like ride-hailing apps. The spacer lets
            touches through to the map above the sheet. */}
        <div className="track-scroll" ref={scrollRef}>
          <div className="track-spacer" aria-hidden="true" />
          <section className="track-sheet">
            <i className="track-grip" aria-hidden="true" />
            {error && !data ? (
              <p className="track-note">{error}</p>
            ) : !data ? (
              <p className="track-note">Loading live location…</p>
            ) : (
              <>
                <div className="track-eta">
                  <small>
                    {status === "in_progress"
                      ? "Shoot in progress"
                      : status === "completed"
                        ? "Shoot completed"
                        : eta
                          ? "Estimated arrival"
                          : "Location"}
                  </small>
                  <strong>
                    {status === "in_progress" || status === "completed"
                      ? data.booking.deliverable
                      : eta
                        ? `${eta.from} – ${eta.to}`
                        : data.creatorLocation
                          ? "Route unavailable"
                          : `Waiting for ${first}’s location`}
                  </strong>
                  <span className={`track-live ${isStale ? "stale" : ""}`}>
                    <i />
                    {data.creatorLocation
                      ? isStale
                        ? `Last seen ${agoLabel(updatedAt) || "earlier"}`
                        : `Live · updated ${agoLabel(updatedAt)}${
                            data.creatorLocation.accuracy != null ? ` · ±${Math.max(1, data.creatorLocation.accuracy)} m` : ""
                          }`
                      : "Not sharing location yet"}
                    {eta ? (Number(eta.km) < 0.15 ? " · At the shoot location" : ` · ${eta.km} km away`) : ""}
                  </span>
                </div>

                <div className="track-person">
                  {data.creator?.image ? <img src={data.creator.image} alt="" /> : <b>{first.slice(0, 1)}</b>}
                  <p>
                    <strong>{name}</strong>
                    <small>Creator{data.creator?.handle ? ` · ${data.creator.handle}` : ""}</small>
                  </p>
                  {data.booking.threadId && (
                    <button
                      type="button"
                      className="track-round light"
                      aria-label={`Message ${first}`}
                      onClick={() => {
                        onClose();
                        openChat({ threadId: data.booking.threadId });
                      }}
                    >
                      <Icon name="message" size={17} />
                    </button>
                  )}
                </div>

                <div className="track-route-card">
                  <p>
                    <span className="dot from" aria-hidden="true" />
                    <span>
                      <small>Creator</small>
                      {data.creatorLocation ? data.creatorLocation.city || "Current location" : "Location not shared yet"}
                    </span>
                  </p>
                  <p>
                    <span className="dot to" aria-hidden="true" />
                    <span>
                      <small>Shoot location</small>
                      {data.destination?.label || "Not set"}
                    </span>
                  </p>
                </div>

                {data.destination && (
                  <a
                    className="track-gmaps"
                    href={
                      data.creatorLocation
                        ? googleMapsDirectionsUrl(data.destination, data.creatorLocation)
                        : googleMapsPlaceUrl(data.destination)
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name="pin" size={15} />
                    {data.creatorLocation ? "Open route in Google Maps" : "Open shoot location in Google Maps"}
                  </a>
                )}

                <h3 className="track-steps-title">Booking status</h3>
                <ol className="track-steps">
                  {steps.map((step) => (
                    <li key={step.label} className={step.done ? "done" : step.current ? "current" : ""}>
                      <span aria-hidden="true">{step.done && <Icon name="check" size={11} />}</span>
                      <p>
                        <strong>{step.label}</strong>
                        {step.detail && <small>{step.detail}</small>}
                      </p>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );

  return createPortal(screen, document.body);
}
