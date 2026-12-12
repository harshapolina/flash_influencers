import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

// Haptics only fire in the native app; on the web they are silent no-ops.
const native = Capacitor.isNativePlatform();

export const haptic = {
  /** Selection change: tabs, segmented controls, chips. */
  selection() {
    if (native) void Haptics.selectionChanged().catch(() => {});
  },
  /** A light physical tap: toggles, snapping a sheet. */
  light() {
    if (native) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  },
  /** A firm tap: committing a primary action. */
  medium() {
    if (native) void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
  },
  success() {
    if (native) void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  },
  warning() {
    if (native) void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
  },
};
