import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../../lib/api";
import { onBookingChanged, openLiveBooking } from "../../lib/bookingEvents";
import { Icon } from "../../lib/icons";
import { useAppStore } from "../../store/AppStore";
import type { Booking, BookingStatus } from "../../types";
import { nextStep, ongoing } from "./LiveBookingCard";
import "./liveDock.css";

type Role = "brand" | "creator";

/** Creator photos by id, fetched once when the home cache doesn't have them. */
const photoCache = new Map<number, string>();
let photoLoad: Promise<void> | null = null;
const loadPhotos = () =>
  (photoLoad ??= api
    .listCreators({
      query: "",
      category: "all",
      city: "All",
      niche: "For you",
      minFollowers: 0,
      maxFollowers: 10_000_000,
      availableOnly: false,
      savedOnly: false,
      sort: "match",
    })
    .then(({ creators }) => creators.forEach((c) => c.image && photoCache.set(c.id, c.image)))
    .catch(() => {}));

export const STEPS = ["Sent", "Booked", "Shoot", "Done"];
export const stepOf = (b: Booking) => {
  const s: BookingStatus = b.status;
  if (s === "pending") return 0;
  if (s === "accepted") return 1;
  if (s === "in_progress") return 2;
  return 3;
};

export const label = (b: Booking, role: Role) => {
  if (b.status === "pending") return role === "creator" ? "New request" : "Request sent";
  if (b.status === "accepted" && b.confirm && !b.confirm.paidAt) return "Confirming";
  if (b.status === "accepted" && b.journey?.arrivedAt) return "Arrived";
  if (b.status === "accepted" && b.journey?.startedAt) return "On the way";
  if (b.status === "accepted") return "Booked";
  if (b.status === "in_progress") return b.shotAt ? "Content due" : "Shooting";
  if (b.status === "delivered") return "Delivered";
  return "In review";
};

/** Dock and island ask at the same moment: share one request. */
let shared: { at: number; req: ReturnType<typeof api.listBookings> } | null = null;
const listBookingsShared = () => {
  if (!shared || Date.now() - shared.at > 1500) shared = { at: Date.now(), req: api.listBookings() };
  return shared.req;
};
onBookingChanged(() => {
  shared = null;
});

/** The booking that matters right now (and how many others are live), shared by the dock and the Dynamic Island. */
export function useLiveBooking(role: Role) {
  const { state } = useAppStore();
  const [items, setItems] = useState<Booking[]>([]);

  const load = useCallback(async () => {
    try {
      const { bookings } = await listBookingsShared();
      // Whatever needs a tap (or is live right now) first, then the newest.
      const rank = (b: Booking) => ({ warn: 0, go: 1 } as Record<string, number>)[nextStep(b, role).tone] ?? 2;
      const list = ongoing(bookings || []).sort(
        (a, b) => rank(a) - rank(b) || Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
      setItems(list);
    } catch {
      /* keep the last good list */
    }
  }, [role]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 12_000);
    const off = onBookingChanged(() => void load());
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [load]);

  const b = items[0] as Booking | undefined;
  const peer = b ? (role === "brand" ? b.creatorName || "Creator" : b.brandName || "Brand") : "";
  const [, bump] = useState(0);
  const cached = b && role === "brand" ? state.creatorsCache.find((c) => c.id === b.creatorId)?.image : undefined;
  const image = b && role === "brand" ? cached || photoCache.get(b.creatorId) : undefined;
  useEffect(() => {
    if (b && role === "brand" && !image) void loadPhotos().then(() => bump((n) => n + 1));
  }, [b, role, image]);
  const step = b ? nextStep(b, role) : null;
  const title = b ? label(b, role) : "";
  const detail = b && step ? (step.text.startsWith(`${title} · `) ? step.text.slice(title.length + 3).replace(/^./, (c) => c.toUpperCase()) : step.text) : "";
  return { b, items, peer, image, step, title, detail, current: b ? stepOf(b) : 0 };
}

/**
 * Uber-style live strip docked to the top of the tab bar: the one booking that matters right now,
 * where it stands, and a tap to open it. Shows on every tab while something is in flight.
 */
export function LiveDock({ role }: { role: Role }) {
  const { b, items, peer, image, step, title, detail, current } = useLiveBooking(role);

  useEffect(() => {
    const root = document.documentElement;
    if (b) root.dataset.liveDock = "1";
    else delete root.dataset.liveDock;
    return () => {
      delete root.dataset.liveDock;
    };
  }, [b]);

  // Screens end clear of the strip: measure where it really sits (safe areas, text size, one or two
  // lines) and give every scrolling screen exactly that much room at the bottom.
  const dockRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    const el = dockRef.current;
    if (!b || !el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (!r.height) return;
      const ty = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42 || 0;
      root.style.setProperty("--live-dock-clear", `${Math.ceil(window.innerHeight - (r.top - ty) + 20)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    const settle = window.setTimeout(measure, 600);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.clearTimeout(settle);
      root.style.removeProperty("--live-dock-clear");
    };
  }, [b, step?.text]);

  return (
    <AnimatePresence>
      {b && step && (
        <motion.button
          ref={dockRef}
          key="live-dock"
          type="button"
          className={`live-dock tone-${step.tone || "idle"}`}
          onClick={() => openLiveBooking(b.id)}
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          transition={{ type: "spring", duration: 0.45, bounce: 0.12 }}
          aria-label={`${peer}: ${step.text}. Open booking`}
        >
          <span className="live-dock-row">
            <span className="live-dock-avatar">
              {image ? <img src={image} alt="" /> : peer.slice(0, 1).toUpperCase()}
              <i aria-hidden="true" />
            </span>
            <span className="live-dock-copy">
              <strong>
                {title}
                <em>· {peer.split(" ")[0]}</em>
              </strong>
              <small>{detail}</small>
            </span>
            {items.length > 1 && <b className="live-dock-more">+{items.length - 1}</b>}
            <span className="live-dock-go" aria-hidden="true">
              <Icon name="chevron" size={15} />
            </span>
          </span>
          <span className="live-dock-steps" aria-hidden="true">
            {STEPS.map((s, i) => (
              <span key={s} className={i < current ? "done" : i === current ? "now" : ""}>
                <i />
              </span>
            ))}
          </span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
