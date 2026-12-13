import { Capacitor } from "@capacitor/core";

/**
 * What kind of iPhone (if any) the app is running on, so iPhone-only touches can switch on.
 * Sets data attributes on <html>: data-ios, data-standalone, data-island (hardware|notch|simulated).
 */

const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
// iPadOS reports itself as a Mac; touch points give it away.
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
export const isIPhone = /iPhone|iPod/.test(ua);
export const isAndroid = /Android/.test(ua);
export const isNative = Capacitor.isNativePlatform();

/** Opened from the Home Screen (no Safari chrome around the app). */
export const isStandalone =
  typeof window !== "undefined" &&
  (Boolean((navigator as Navigator & { standalone?: boolean }).standalone) ||
    window.matchMedia?.("(display-mode: standalone)").matches);

/** Desktop preview of the phone app (mouse + wide screen): draws a simulated iPhone island. */
const isDesktopPreview = () =>
  !isIOS && !isAndroid && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

/** The top safe-area inset in CSS px: 59–62 on Dynamic Island iPhones, 44–50 on notch iPhones. */
export function safeTop(): number {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;left:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return h;
}

export type IslandMode = "hardware" | "notch" | "simulated" | "floating" | "none";

/**
 * hardware  — a real Dynamic Island sits at the top (Home Screen app): we grow out of it.
 * notch     — a notch iPhone opened from the Home Screen: live activities drop in under the notch.
 * floating  — iPhone in a Safari tab: live activities float at the top of the page.
 * simulated — desktop preview: draw the whole island, idle pill included.
 */
export function islandMode(): IslandMode {
  // Demos and QA can force a mode: localStorage["orbitly.island"] = "hardware" | "notch" | "floating" | "simulated" | "none".
  const forced = localStorage.getItem("orbitly.island") as IslandMode | null;
  if (forced && ["hardware", "notch", "floating", "simulated", "none"].includes(forced)) return forced;
  if (isNative) return "none";
  if (isIPhone && isStandalone) {
    const top = safeTop();
    return top >= 51 ? "hardware" : "notch";
  }
  if (isIPhone) return "floating";
  if (isDesktopPreview()) return "simulated";
  return "none";
}

/** Call once at startup: tags <html> so CSS can tune itself for iPhones. */
export function tagDevice() {
  const root = document.documentElement;
  if (isIOS) root.dataset.ios = "1";
  if ((isIOS || isAndroid) && !isNative) root.dataset.phone = "1";
  if (isStandalone) root.dataset.standalone = "1";
}
