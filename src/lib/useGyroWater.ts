import { useEffect, useRef, type RefObject } from "react";

type GyroSample = {
  roll: number;
  pitch: number;
};

type PermissionCtor = {
  requestPermission?: () => Promise<"granted" | "denied">;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function getDeviceOrientationEvent(): PermissionCtor | undefined {
  return typeof window !== "undefined" && "DeviceOrientationEvent" in window
    ? (window.DeviceOrientationEvent as unknown as PermissionCtor)
    : undefined;
}

function getDeviceMotionEvent(): PermissionCtor | undefined {
  return typeof window !== "undefined" && "DeviceMotionEvent" in window
    ? (window.DeviceMotionEvent as unknown as PermissionCtor)
    : undefined;
}

function hasMotionSensors() {
  return Boolean(getDeviceOrientationEvent() || getDeviceMotionEvent());
}

function screenAngle() {
  const so = window.screen?.orientation?.angle;
  if (typeof so === "number") return so;
  const legacy = (window as Window & { orientation?: number }).orientation;
  return typeof legacy === "number" ? legacy : 0;
}

function fromGravity(ax: number, ay: number, az: number): GyroSample {
  const angle = ((screenAngle() % 360) + 360) % 360;
  let x = ax;
  let y = ay;
  if (angle === 90) {
    x = ay;
    y = -ax;
  } else if (angle === 180) {
    x = -ax;
    y = -ay;
  } else if (angle === 270) {
    x = -ay;
    y = ax;
  }

  const roll = Math.atan2(x, Math.sqrt(y * y + az * az)) * (180 / Math.PI);
  const pitch = Math.atan2(y, Math.sqrt(x * x + az * az)) * (180 / Math.PI);
  return {
    roll: clamp(roll, -55, 55),
    pitch: clamp(pitch, -55, 55),
  };
}

function fromOrientation(beta: number, gamma: number): GyroSample {
  return {
    roll: clamp(gamma || 0, -55, 55),
    pitch: clamp((beta || 0) - 45, -55, 55),
  };
}

/** Safe on emulator / desktop when DeviceOrientationEvent is missing. */
export async function ensureMotionPermission() {
  const DOE = getDeviceOrientationEvent();
  const DME = getDeviceMotionEvent();
  if (!DOE && !DME) return false;

  try {
    if (typeof DME?.requestPermission === "function") {
      const motion = await DME.requestPermission();
      if (motion !== "granted") return false;
    }
    if (typeof DOE?.requestPermission === "function") {
      const orientation = await DOE.requestPermission();
      return orientation === "granted";
    }
  } catch {
    return false;
  }
  return true;
}

/**
 * Drives CSS vars from phone gyro when available.
 * If sensors are missing (emulator/desktop), leaves the CSS fill + wave alone.
 */
export function useGyroWater(active: boolean, target: RefObject<HTMLElement | null>) {
  const sampleRef = useRef<GyroSample>({ roll: 0, pitch: 0 });
  const smoothRef = useRef({ roll: 0, pitch: 0, vx: 0, vy: 0 });
  const rafRef = useRef(0);
  const sourceRef = useRef<"none" | "motion" | "orientation">("none");

  useEffect(() => {
    const node = target.current;
    if (!active || !node) {
      if (node) {
        node.style.removeProperty("--iw-tilt");
        node.style.removeProperty("--iw-x");
        node.style.removeProperty("--iw-y");
        node.style.removeProperty("--iw-skew");
        node.style.removeProperty("--iw-glow");
        node.dataset.gyro = "off";
      }
      return;
    }

    node.dataset.gyro = "off";

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    // Emulator / desktop WebView: no sensor API → keep normal fill animation.
    if (!hasMotionSensors()) {
      return;
    }

    let alive = true;
    sourceRef.current = "none";

    const markLive = () => {
      if (node.dataset.gyro !== "on") node.dataset.gyro = "on";
    };

    const onMotion = (event: Event) => {
      const motion = event as DeviceMotionEvent;
      const g = motion.accelerationIncludingGravity;
      if (!g || g.x == null || g.y == null || g.z == null) return;
      if (Math.abs(g.x) + Math.abs(g.y) + Math.abs(g.z) < 0.15) return;
      sampleRef.current = fromGravity(g.x, g.y, g.z);
      sourceRef.current = "motion";
      markLive();
    };

    const onOrientation = (event: Event) => {
      if (sourceRef.current === "motion") return;
      const orientation = event as DeviceOrientationEvent;
      if (orientation.gamma == null || orientation.beta == null) return;
      if (orientation.alpha == null && orientation.beta === 0 && orientation.gamma === 0) return;
      sampleRef.current = fromOrientation(orientation.beta, orientation.gamma);
      sourceRef.current = "orientation";
      markLive();
    };

    const tick = () => {
      if (!alive || !target.current) return;
      const el = target.current;

      if (sourceRef.current === "none") {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      const sample = sampleRef.current;
      const smooth = smoothRef.current;

      const follow = sourceRef.current === "motion" ? 0.48 : 0.36;
      const stiffness = 0.34;
      const damping = 0.7;
      const ax = (sample.roll - smooth.roll) * stiffness;
      const ay = (sample.pitch - smooth.pitch) * stiffness;
      smooth.vx = (smooth.vx + ax) * damping;
      smooth.vy = (smooth.vy + ay) * damping;
      smooth.roll += smooth.vx + (sample.roll - smooth.roll) * follow;
      smooth.pitch += smooth.vy + (sample.pitch - smooth.pitch) * follow;

      const tilt = clamp(smooth.roll, -28, 28);
      const x = clamp(smooth.roll * 0.55, -18, 18);
      const y = clamp(smooth.pitch * 0.18, -6, 6);
      const skew = clamp(smooth.roll * -0.28, -12, 12);
      const glow = clamp(Math.abs(smooth.roll) / 36, 0, 1);

      el.style.setProperty("--iw-tilt", `${tilt.toFixed(2)}deg`);
      el.style.setProperty("--iw-x", `${x.toFixed(2)}px`);
      el.style.setProperty("--iw-y", `${y.toFixed(2)}px`);
      el.style.setProperty("--iw-skew", `${skew.toFixed(2)}deg`);
      el.style.setProperty("--iw-glow", glow.toFixed(3));

      rafRef.current = requestAnimationFrame(tick);
    };

    window.addEventListener("devicemotion", onMotion, { passive: true });
    window.addEventListener("deviceorientation", onOrientation, { passive: true });
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      alive = false;
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("devicemotion", onMotion);
      window.removeEventListener("deviceorientation", onOrientation);
      node.dataset.gyro = "off";
      node.style.removeProperty("--iw-tilt");
      node.style.removeProperty("--iw-x");
      node.style.removeProperty("--iw-y");
      node.style.removeProperty("--iw-skew");
      node.style.removeProperty("--iw-glow");
    };
  }, [active, target]);
}
