import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { openLiveBooking } from "../../lib/bookingEvents";
import { Icon } from "../../lib/icons";
import { haptic } from "../../lib/haptics";
import { islandMode, type IslandMode } from "../../lib/device";
import type { Booking } from "../../types";
import { STEPS, useLiveBooking } from "./LiveDock";
import "./dynamicIsland.css";

type Role = "brand" | "creator";
type Size = "idle" | "compact" | "expanded";

/** One-word status for the compact island, like a Live Activity's trailing view. */
const SHORT: Record<string, string> = {
  "New request": "New",
  "Request sent": "Sent",
  Confirming: "Confirm",
  "On the way": "En route",
  Arrived: "Arrived",
  Booked: "Booked",
  Shooting: "Live",
  "Content due": "Due",
  Delivered: "Delivered",
  "In review": "Review",
};

const toneOf = (b: Booking, warn: boolean) =>
  b.status === "in_progress" && !b.shotAt ? "live" : warn ? "action" : b.status === "accepted" ? "ok" : "calm";

/** Elapsed time since the shoot started, ticking once a second while it is on screen. */
function useElapsed(since?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [since]);
  if (!since) return "";
  const s = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Pill sizes per device: a real island is 126×37 at 11px from the top; the desktop preview draws a smaller one inside its 35px status bar. */
function geometry(mode: IslandMode, vw: number) {
  const expandedW = Math.min(vw - 16, 400);
  switch (mode) {
    case "hardware":
      return { top: 11, idle: [126, 37], compact: [Math.max(160, Math.min(250, vw - 144)), 37], expanded: [expandedW, 168] };
    case "simulated":
      return { top: 5, idle: [96, 26], compact: [Math.max(124, Math.min(210, vw - 196)), 26], expanded: [expandedW, 168] };
    default:
      return { top: 0, idle: [0, 0], compact: [Math.min(220, vw - 48), 30], expanded: [expandedW, 168] };
  }
}

/**
 * iPhone Dynamic Island for the live booking: a compact pill (who + status or a running shoot timer),
 * that expands on tap — or by itself for a few seconds when the booking moves on — into a Live Activity card.
 */
export function DynamicIsland({ role }: { role: Role }) {
  const mode = useMemo(islandMode, []);
  const reduce = useReducedMotion();
  const { b, items, peer, image, step, title, detail, current } = useLiveBooking(role);
  const [expanded, setExpanded] = useState(false);
  const [vw, setVw] = useState(() => window.innerWidth);
  const ref = useRef<HTMLDivElement>(null);
  const autoClose = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // The booking moved on (accepted, shoot started…): open up by itself for a moment, like an iOS alert.
  const key = b ? `${b.id}:${b.status}:${title}` : "";
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    if (!key) return;
    if (lastKey.current !== null && lastKey.current !== key) {
      setExpanded(true);
      haptic.success();
      window.clearTimeout(autoClose.current);
      autoClose.current = window.setTimeout(() => setExpanded(false), 4200);
    }
    lastKey.current = key;
  }, [key]);

  // Tap anywhere else to fold it back, the way the real island does.
  useEffect(() => {
    if (!expanded) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setExpanded(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [expanded]);

  useEffect(() => () => window.clearTimeout(autoClose.current), []);
  useEffect(() => {
    if (!b) setExpanded(false);
  }, [b]);

  const timer = useElapsed(b?.status === "in_progress" && !b.shotAt ? b.startedAt || b.journey?.arrivedAt : undefined);

  if (mode === "none") return null;
  const size: Size = !b || !step ? "idle" : expanded ? "expanded" : "compact";
  // Only the desktop preview and real islands have an idle pill to draw.
  if (size === "idle" && mode !== "simulated" && mode !== "hardware") return null;

  const g = geometry(mode, vw);
  const [w, h] = g[size];
  const tone = b && step ? toneOf(b, step.tone === "warn") : "calm";
  const small = mode === "simulated" && size !== "expanded";
  const spring = reduce ? { duration: 0.18 } : { type: "spring" as const, duration: 0.55, bounce: 0.26 };
  const fade = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, scale: 0.92, filter: "blur(4px)" },
        animate: { opacity: 1, scale: 1, filter: "blur(0px)" },
        exit: { opacity: 0, scale: 0.92, filter: "blur(4px)" },
      };

  const open = () => {
    if (!b) return;
    haptic.medium();
    setExpanded(false);
    openLiveBooking(b.id);
  };

  const avatar = (px: number) => (
    <span className="di-avatar" style={{ width: px, height: px, fontSize: px * 0.45 }}>
      {image ? <img src={image} alt="" /> : peer.slice(0, 1).toUpperCase()}
    </span>
  );

  return (
    <div
      className={`dynamic-island-wrap mode-${mode}`}
      style={{ top: mode === "hardware" || mode === "simulated" ? g.top : undefined }}
      aria-live="polite"
    >
      <motion.div
        ref={ref}
        className={`dynamic-island size-${size} tone-${tone} ${small ? "is-small" : ""}`}
        initial={false}
        animate={{ width: w, height: h, borderRadius: size === "expanded" ? 44 : h / 2 }}
        transition={spring}
        role={size === "idle" ? undefined : "button"}
        tabIndex={size === "idle" ? -1 : 0}
        aria-label={b && step ? `${title} · ${peer}. ${detail}` : undefined}
        aria-expanded={size === "idle" ? undefined : expanded}
        onClick={() => {
          if (size === "compact") {
            haptic.light();
            window.clearTimeout(autoClose.current);
            setExpanded(true);
          } else if (size === "expanded") open();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setExpanded(false);
          if ((e.key === "Enter" || e.key === " ") && size !== "idle") {
            e.preventDefault();
            if (size === "compact") setExpanded(true);
            else open();
          }
        }}
        drag={size === "expanded" ? "y" : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.25, bottom: 0.05 }}
        onDragEnd={(_, info) => {
          if (info.offset.y < -24 || info.velocity.y < -300) setExpanded(false);
        }}
        onPointerDown={() => window.clearTimeout(autoClose.current)}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {size === "compact" && b && (
            <motion.div key="compact" className="di-compact" {...fade} transition={{ duration: 0.22 }}>
              {avatar(small ? 18 : mode === "hardware" ? 26 : 22)}
              <span className="di-trail">
                {tone === "live" && <i className="di-dot" aria-hidden="true" />}
                {tone === "live" && timer ? timer : SHORT[title] || title}
              </span>
            </motion.div>
          )}
          {size === "expanded" && b && step && (
            <motion.div key="expanded" className="di-expanded" {...fade} transition={{ duration: 0.26, delay: reduce ? 0 : 0.06 }}>
              <div className="di-head">
                {avatar(46)}
                <div className="di-copy">
                  <strong>{title}</strong>
                  <small>
                    {peer}
                    {items.length > 1 ? ` · +${items.length - 1} more` : ""}
                  </small>
                </div>
                {tone === "live" && timer ? (
                  <span className="di-big">
                    <i className="di-dot" aria-hidden="true" />
                    {timer}
                  </span>
                ) : (
                  <span className="di-open" aria-hidden="true">
                    <Icon name="chevron" size={16} />
                  </span>
                )}
              </div>
              <p className="di-detail">{detail}</p>
              <div className="di-steps" aria-hidden="true">
                {STEPS.map((s, i) => (
                  <span key={s} className={i < current ? "done" : i === current ? "now" : ""}>
                    <i />
                    <em>{s}</em>
                  </span>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
