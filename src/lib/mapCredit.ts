/**
 * Map credits ("© OpenStreetMap…") fold into a small "i" in the map corner; a tap shows them.
 * OpenStreetMap's licence needs the credit to stay reachable, so it is tucked away, not removed.
 */
const CREDIT = ".leaflet-control-attribution, .track-credit, .real-map-credit, .maplibregl-ctrl-attrib";

export function installMapCredits() {
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target as Element | null;
      const credit = target?.closest?.(CREDIT);
      // Let the links inside an open credit work; a tap anywhere else on it toggles it.
      if (credit && !(credit.classList.contains("is-open") && target?.closest("a"))) {
        e.preventDefault();
        e.stopPropagation();
        credit.classList.toggle("is-open");
        return;
      }
      document.querySelectorAll(`${CREDIT.split(", ").map((c) => `${c}.is-open`).join(", ")}`).forEach((c) => c.classList.remove("is-open"));
    },
    true,
  );
}
