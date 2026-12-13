import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

const native = Capacitor.isNativePlatform();
const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
const iosWeb = !native && (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1));

/**
 * Safari has no vibration API, but since iOS 18 toggling a native `<input switch>` plays the system
 * haptic tick. A hidden switch, clicked through its label, gives the web app real iPhone haptics.
 */
let iosSwitch: HTMLLabelElement | null = null;
function iosTick() {
  if (!iosSwitch) {
    iosSwitch = document.createElement("label");
    iosSwitch.setAttribute("aria-hidden", "true");
    iosSwitch.style.cssText = "position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-99px;top:0";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    iosSwitch.appendChild(input);
    document.body.appendChild(iosSwitch);
  }
  iosSwitch.click();
}

function web(pattern: number[]) {
  try {
    if (iosWeb) {
      // One tick per pulse; the gaps in the pattern space them out.
      let at = 0;
      pattern.forEach((ms, i) => {
        if (i % 2 === 0) {
          // The first tick must run inside the tap itself, or Safari skips it.
          if (at === 0) iosTick();
          else window.setTimeout(iosTick, at);
        }
        at += ms;
      });
    } else if ("vibrate" in navigator && (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive !== false) {
      // Only inside a tap: browsers block (and log) vibration that isn't.
      navigator.vibrate(pattern);
    }
  } catch {
    /* haptics are a nicety */
  }
}

export const haptic = {
  /** Selection change: tabs, segmented controls, chips. */
  selection() {
    if (native) void Haptics.selectionChanged().catch(() => {});
    else web([8]);
  },
  /** A light physical tap: toggles, snapping a sheet. */
  light() {
    if (native) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    else web([10]);
  },
  /** A firm tap: committing a primary action. */
  medium() {
    if (native) void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
    else web([18]);
  },
  success() {
    if (native) void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    else web([12, 90, 18]);
  },
  warning() {
    if (native) void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
    else web([20, 80, 20, 80, 20]);
  },
};

/** Call once at startup: a selection tick on tab bars, tabs and switches across the app. */
export function installTapHaptics() {
  document.addEventListener(
    "click",
    (e) => {
      const el = (e.target as Element | null)?.closest?.('nav button, [role="tab"], [role="switch"]');
      if (el && !(el as HTMLButtonElement).disabled) haptic.selection();
    },
    true,
  );
}
