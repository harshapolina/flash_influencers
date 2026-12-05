import { useEffect, useRef } from "react";
import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";
import { api, apiBaseUrl, getToken } from "../../lib/api";
import { useAppStore } from "../../store/AppStore";

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

const CHECK_BOOKINGS_MS = 60_000;
const MIN_SEND_MS = 10_000;
const MIN_MOVE_METERS = 15;
/** Fixes worse than this are only sent when nothing better has been sent yet. */
const POOR_ACCURACY_M = 150;

type Fix = { lat: number; lon: number; accuracy: number };

function metersBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Native HTTP for the location upload: Android throttles WebView requests after a few
 * minutes in the background, native requests keep going.
 */
async function uploadNative(body: Fix & { city: string }) {
  const token = getToken();
  if (!token) return;
  await CapacitorHttp.request({
    url: `${apiBaseUrl()}/creators/me/location`,
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    data: body,
  });
}

/**
 * While the creator has an accepted or in-progress booking, share the device's precise
 * live position so the brand can track arrival. Nothing is shared otherwise.
 *
 * - Android app: a background location service keeps reporting with the app in the
 *   background or swiped off screen (Android shows a "Sharing your location" notification).
 * - Browser: high-accuracy GPS while the page is open; browsers stop all location access
 *   once the tab is closed.
 */
export function useShareLiveLocation() {
  const { state } = useAppStore();
  const cityRef = useRef(state.location?.city || "");
  cityRef.current = state.location?.city || cityRef.current;

  useEffect(() => {
    const native = Capacitor.isNativePlatform();
    if (!native && !("geolocation" in navigator)) return;
    let webWatch: number | null = null;
    let nativeWatch: Promise<string> | null = null;
    let lastSent = 0;
    let last: Fix | null = null;
    let stopped = false;

    const send = (fix: Fix) => {
      const now = Date.now();
      const moved = last ? metersBetween(last, fix) : Infinity;
      const sharper = last ? fix.accuracy < last.accuracy * 0.6 : true;
      // Skip a rough fix once a good one is known, unless the creator clearly moved.
      if (last && fix.accuracy > POOR_ACCURACY_M && moved < fix.accuracy) return;
      if (now - lastSent < MIN_SEND_MS && moved < MIN_MOVE_METERS && !sharper) return;
      lastSent = now;
      last = fix;
      const body = { ...fix, accuracy: Math.round(fix.accuracy), city: cityRef.current || "Current location" };
      const upload = native ? uploadNative(body) : api.updateCreatorLocation(body);
      void upload.catch(() => {});
    };

    const startWatching = () => {
      if (native) {
        if (nativeWatch) return;
        nativeWatch = BackgroundGeolocation.addWatcher(
          {
            backgroundTitle: "Sharing your location",
            backgroundMessage: "The brand can see you on the way to your booking.",
            requestPermissions: true,
            stale: false,
            distanceFilter: 10,
          },
          (position, error) => {
            if (error || !position) return;
            send({ lat: position.latitude, lon: position.longitude, accuracy: position.accuracy });
          },
        );
        nativeWatch.catch(() => {
          nativeWatch = null;
        });
        return;
      }
      if (webWatch !== null) return;
      webWatch = navigator.geolocation.watchPosition(
        (pos) => send({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy }),
        () => {},
        // maximumAge 0: always a fresh GPS fix, never a cached network guess.
        { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
      );
    };

    const stopWatching = () => {
      if (nativeWatch) {
        const pending = nativeWatch;
        nativeWatch = null;
        void pending.then((id) => BackgroundGeolocation.removeWatcher({ id })).catch(() => {});
      }
      if (webWatch !== null) {
        navigator.geolocation.clearWatch(webWatch);
        webWatch = null;
      }
    };

    const check = async () => {
      try {
        const { bookings } = await api.listBookings();
        if (stopped) return;
        const active = bookings.some((b) => b.status === "accepted" || b.status === "in_progress");
        if (active) startWatching();
        else stopWatching();
      } catch {
        /* keep the current state; try again on the next check */
      }
    };

    void check();
    const timer = window.setInterval(check, CHECK_BOOKINGS_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      stopWatching();
    };
  }, []);
}
