import { Capacitor } from "@capacitor/core";

export type GeoPoint = { lat: number; lon: number; accuracy?: number };

async function nativePosition(): Promise<GeoPoint> {
  const { Geolocation } = await import("@capacitor/geolocation");
  const perm = await Geolocation.requestPermissions();
  if (perm.location === "denied") {
    throw new Error("Location permission denied");
  }
  const pos = await Geolocation.getCurrentPosition({
    enableHighAccuracy: true,
    timeout: 15000,
  });
  return {
    lat: pos.coords.latitude,
    lon: pos.coords.longitude,
    accuracy: pos.coords.accuracy,
  };
}

function browserPosition(): Promise<GeoPoint> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not available on this device"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      (err) => reject(new Error(err.message || "Could not read location")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 },
    );
  });
}

/** Current device position — Capacitor on native, browser geolocation elsewhere. */
export async function getCurrentPosition(): Promise<GeoPoint> {
  if (Capacitor.isNativePlatform()) {
    try {
      return await nativePosition();
    } catch {
      /* fall through to browser geolocation in WebView */
    }
  }
  return browserPosition();
}

export function watchPosition(
  onPoint: (point: GeoPoint) => void,
  onError?: (message: string) => void,
): () => void {
  let cancelled = false;
  let watchId: number | null = null;
  let nativeWatchId: string | null = null;

  const run = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        const { Geolocation } = await import("@capacitor/geolocation");
        await Geolocation.requestPermissions();
        nativeWatchId = await Geolocation.watchPosition(
          { enableHighAccuracy: true },
          (pos, err) => {
            if (cancelled) return;
            if (err || !pos) {
              onError?.(err?.message || "Location watch failed");
              return;
            }
            onPoint({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
            });
          },
        );
        return;
      } catch (err) {
        onError?.(err instanceof Error ? err.message : "Location unavailable");
      }
    }

    if (!navigator.geolocation) {
      onError?.("Geolocation is not available on this device");
      return;
    }
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (cancelled) return;
        onPoint({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => onError?.(err.message || "Location watch failed"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
  };

  void run();

  return () => {
    cancelled = true;
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    if (nativeWatchId) {
      void import("@capacitor/geolocation").then(({ Geolocation }) => {
        void Geolocation.clearWatch({ id: nativeWatchId! });
      });
    }
  };
}
