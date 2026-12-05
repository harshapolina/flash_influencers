import { useEffect, useRef, useState, type RefObject } from "react";
import { createAppMap, type AppMap, type LatLon } from "./appMap";
import { currentMapTheme } from "./mapConfig";

/**
 * Creates one OpenStreetMap vector map in `container` and keeps it in sync with the app's
 * light/dark theme. Returns the map once it is ready.
 */
export function useVectorMap(
  container: RefObject<HTMLDivElement | null>,
  options: { center: LatLon; zoom: number; interactive?: boolean },
) {
  const [map, setMap] = useState<AppMap | null>(null);
  const initial = useRef(options);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let disposed = false;
    let instance: AppMap | null = null;
    const host = document.createElement("div");
    host.className = "app-map-host";
    el.append(host);

    createAppMap(host, {
      center: initial.current.center,
      zoom: initial.current.zoom,
      interactive: initial.current.interactive ?? false,
      theme: currentMapTheme(),
    })
      .then((created) => {
        if (disposed) {
          created.destroy();
          return;
        }
        instance = created;
        setMap(created);
      })
      .catch(() => {});

    // Follow the app theme (Settings → Appearance or the system setting).
    const observer = new MutationObserver(() => instance?.setTheme(currentMapTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    return () => {
      disposed = true;
      observer.disconnect();
      instance?.destroy();
      host.remove();
      setMap(null);
    };
  }, [container]);

  return map;
}
