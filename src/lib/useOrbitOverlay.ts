import { useEffect } from "react";

/** Hide the floating tab bar while a full-screen / bottom overlay is open. */
export function useOrbitOverlay(active = true) {
  useEffect(() => {
    if (!active) return;
    document.body.classList.add("orbit-overlay-open");
    return () => document.body.classList.remove("orbit-overlay-open");
  }, [active]);
}
