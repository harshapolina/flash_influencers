import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

/**
 * Android back button, in the order a user expects:
 *   1. close the sheet or dialog that's on top of the screen
 *   2. close an open screen registered with useBackHandler (chat, notifications, a flow…)
 *   3. press the screen's own visible "Back" button (settings sub-pages, onboarding steps)
 *   4. a "root" handler, e.g. go back to the Home tab
 *   5. on Home: send the app to the background (it keeps running, like other Android apps)
 */

type Entry = { run: () => void; root: boolean; at: number };
const entries = new Set<Entry>();
let counter = 0;

/** While `active`, back calls `onBack`. The most recently activated handler runs first. */
export function useBackHandler(onBack: () => void, active = true, options: { root?: boolean } = {}) {
  const ref = useRef(onBack);
  ref.current = onBack;
  const root = Boolean(options.root);
  useEffect(() => {
    if (!active) return;
    const entry: Entry = { run: () => ref.current(), root, at: ++counter };
    entries.add(entry);
    return () => {
      entries.delete(entry);
    };
  }, [active, root]);
}

const LAYER = '.sheet-layer, [role="dialog"], [aria-modal="true"]';
const CLOSE = 'button[aria-label^="Close" i], button[aria-label="Back" i], button[aria-label="Go back" i], button[aria-label="Cancel" i], button[aria-label="Dismiss" i], .sheet-close';
const BACK = 'button[aria-label="Back" i], button[aria-label="Go back" i]';

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && getComputedStyle(el).visibility !== "hidden";
};

/** The sheet or dialog the user is looking at: whatever is on top in the middle of the screen. */
function topLayer(): HTMLElement | null {
  const points = [0.5, 0.75, 0.25].map((y) => document.elementFromPoint(window.innerWidth / 2, window.innerHeight * y));
  for (const hit of points) {
    const layer = hit?.closest<HTMLElement>(LAYER);
    if (layer) return layer.parentElement?.closest<HTMLElement>(LAYER) ?? layer;
  }
  return null;
}

function closeLayer(layer: HTMLElement): boolean {
  const button = [...layer.querySelectorAll<HTMLButtonElement>(CLOSE)].find((b) => !b.disabled && visible(b));
  if (button) {
    button.click();
    return true;
  }
  // Most sheets close when the dimmed backdrop (the layer itself) is tapped, the rest on Escape.
  layer.click();
  if (!layer.isConnected) return true;
  layer.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  return true;
}

function latest(root: boolean): Entry | undefined {
  let best: Entry | undefined;
  for (const e of entries) if (e.root === root && (!best || e.at > best.at)) best = e;
  return best;
}

function visibleBackButton(): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>(BACK)].find((b) => {
    if (b.disabled || !visible(b)) return false;
    const r = b.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(hit && (hit === b || b.contains(hit)));
  });
}

export function handleBack(): boolean {
  const layer = topLayer();
  if (layer && closeLayer(layer)) return true;
  const screen = latest(false);
  if (screen) {
    screen.run();
    return true;
  }
  const back = visibleBackButton();
  if (back) {
    back.click();
    return true;
  }
  const root = latest(true);
  if (root) {
    root.run();
    return true;
  }
  return false;
}

let installed = false;
/** Call once at startup. Does nothing in a desktop browser. */
export function installBackButton() {
  if (installed || !Capacitor.isNativePlatform()) return;
  installed = true;
  void App.addListener("backButton", () => {
    if (!handleBack()) void App.minimizeApp();
  });
}


/**
 * Phones in a browser: the system back (Safari's edge swipe, Android's back key) walks the same
 * in-app stack instead of leaving the site. One guard entry sits on top of history; each back pops
 * it, we go back one step in the app and put the guard back. With nothing left, the back goes through.
 */
let webInstalled = false;
export function installWebBack() {
  if (webInstalled || Capacitor.isNativePlatform()) return;
  const ua = navigator.userAgent;
  const phone = /iPhone|iPad|iPod|Android/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!phone) return;
  webInstalled = true;

  const GUARD = { orbitlyBack: true };
  if (!(history.state && history.state.orbitlyBack)) history.pushState(GUARD, "");
  let leaving = false;
  window.addEventListener("popstate", () => {
    if (leaving) return;
    if (handleBack()) history.pushState(GUARD, "");
    else {
      leaving = true;
      history.back();
    }
  });

  const standalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone) || matchMedia("(display-mode: standalone)").matches;
  if (standalone && /iPhone|iPad|iPod/.test(ua)) installEdgeSwipe();
}

/**
 * A Home Screen app on iPhone has no Safari around it, so no swipe-back. Give it one:
 * drag in from the left edge, a chevron follows the finger, let go past the line to go back.
 */
function installEdgeSwipe() {
  const EDGE = 22;
  const GO = 72;
  let start: { x: number; y: number; id: number } | null = null;
  let dx = 0;
  let cue: HTMLDivElement | null = null;

  const showCue = (x: number, y: number) => {
    if (!cue) {
      cue = document.createElement("div");
      cue.className = "edge-back-cue";
      cue.setAttribute("aria-hidden", "true");
      cue.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>';
      document.body.appendChild(cue);
    }
    const p = Math.min(1, x / GO);
    cue.style.top = `${y - 22}px`;
    cue.style.transform = `translateX(${Math.min(x, GO) * 0.75 - 44}px) scale(${0.7 + p * 0.3})`;
    cue.style.opacity = String(p);
    cue.classList.toggle("is-ready", x >= GO);
  };
  const hideCue = () => {
    if (!cue) return;
    cue.style.opacity = "0";
    cue.style.transform = "translateX(-44px) scale(0.7)";
  };

  window.addEventListener(
    "touchstart",
    (e) => {
      const t = e.touches[0];
      start = e.touches.length === 1 && t.clientX <= EDGE ? { x: t.clientX, y: t.clientY, id: t.identifier } : null;
      dx = 0;
    },
    { passive: true },
  );
  window.addEventListener(
    "touchmove",
    (e) => {
      if (!start) return;
      const t = [...e.touches].find((x) => x.identifier === start!.id);
      if (!t) return;
      dx = t.clientX - start.x;
      if (Math.abs(t.clientY - start.y) > 60 && dx < 30) {
        start = null;
        hideCue();
        return;
      }
      if (dx > 6) showCue(dx, t.clientY);
    },
    { passive: true },
  );
  window.addEventListener("touchend", () => {
    if (start && dx >= GO) handleBack();
    start = null;
    hideCue();
  });
  window.addEventListener("touchcancel", () => {
    start = null;
    hideCue();
  });
}
