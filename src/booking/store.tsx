import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { creators } from "../shared";
import * as E from "./engine";
import type { Booking, Party } from "./engine";
import type { SavedPlace } from "../location";

export type Notice = {
  id: string;
  to: Party;
  creatorId: number | null; // which creator account (null = brand)
  title: string;
  body: string;
  bookingId: string | null;
  at: number;
  read: boolean;
  tone: "info" | "success" | "warning" | "money";
};

export type Withdrawal = { id: string; creatorId: number; amount: number; at: number };

export type DemoState = {
  version: 1;
  clockOffset: number;
  bookings: Booking[];
  notices: Notice[];
  brand: { name: string; credit: number; welcomeOffer: boolean; subscription: "Growth" | "Starter" | "Scale" };
  withdrawals: Withdrawal[];
  applications: { creatorId: number; campaign: string; at: number }[];
  savedCampaigns: { creatorId: number; campaign: string }[];
  settings: Record<string, boolean>;
  /** Saved precise locations + discovery radius. Optional so older saved demos still load. */
  places?: { brand?: SavedPlace; creators?: Record<number, SavedPlace> };
};

const KEY = "orbitly-demo-v1";
const DAY = 24 * 60 * 60 * 1000;

const BASE_BALANCE: Record<number, number> = { 1: 84320, 2: 61200, 3: 38900, 4: 102450 };

function seed(): DemoState {
  return {
    version: 1,
    clockOffset: 0,
    bookings: [],
    notices: [],
    brand: { name: "The Loom", credit: 0, welcomeOffer: true, subscription: "Growth" },
    withdrawals: [],
    applications: [],
    savedCampaigns: [],
    settings: {
      "Booking updates": true,
      "Chat messages": true,
      "Payment receipts": true,
      "Weekly creator picks": false,
    },
  };
}

function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return seed();
    const parsed = JSON.parse(raw) as DemoState;
    return parsed.version === 1 ? parsed : seed();
  } catch {
    return seed();
  }
}

const creatorName = (id: number) => creators.find((c) => c.id === id)?.name ?? "Creator";
const first = (id: number) => creatorName(id).split(" ")[0];

type Toast = { id: string; text: string; tone: Notice["tone"] | "error" };

type Ctx = {
  state: DemoState;
  now: () => number;
  role: Party;
  creatorId: number;
  setRole: (r: Party) => void;
  setCreatorId: (id: number) => void;
  toasts: Toast[];
  banner: Notice | null;
  dismissBanner: () => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  /** Runs an engine action; shows the error as a toast and returns false if it was rejected. */
  act: (id: string, fn: (b: Booking, now: number) => Booking, notify?: (b: Booking) => NoticeDraft[]) => boolean;
  create: (input: E.NewBookingInput) => Booking | null;
  replace: (originalId: string, input: E.NewBookingInput) => { booking: Booking; topUp: number } | null;
  update: (fn: (s: DemoState) => DemoState) => void;
  notify: (drafts: NoticeDraft[]) => void;
  markRead: (to: Party, bookingId?: string) => void;
  fastForward: (ms: number) => void;
  reset: () => void;
  completedTogether: (creatorId: number) => number;
  creatorBalance: (creatorId: number) => number;
};

export type NoticeDraft = Omit<Notice, "id" | "at" | "read">;

const BookingContext = createContext<Ctx | null>(null);

export function useBookings() {
  const ctx = useContext(BookingContext);
  if (!ctx) throw new Error("useBookings must be used inside <BookingProvider>");
  return ctx;
}

export const toBrand = (title: string, body: string, bookingId: string | null, tone: Notice["tone"] = "info"): NoticeDraft => ({
  to: "brand",
  creatorId: null,
  title,
  body,
  bookingId,
  tone,
});
export const toCreator = (
  creatorId: number,
  title: string,
  body: string,
  bookingId: string | null,
  tone: Notice["tone"] = "info",
): NoticeDraft => ({ to: "creator", creatorId, title, body, bookingId, tone });

/** Credit a brand spent on a booking comes back if that booking ends without being completed. */
function creditReturned(prev: Booking, next: Booking) {
  const ended = (b: Booking) => E.isClosed(b.status) && b.status !== "completed";
  return next.creditApplied > 0 && ended(next) && !ended(prev) ? next.creditApplied : 0;
}

/** Runs time-based rules (24h expiry, 72h auto-approve, 24h auto-refund) and emits notices. */
function sweep(state: DemoState, now: number): DemoState {
  let changed = false;
  let creditBack = 0;
  const notices: Notice[] = [];
  const push = (d: NoticeDraft) => notices.push({ ...d, id: E.uid("n"), at: now, read: false });
  const bookings = state.bookings.map((b) => {
    let next = E.expireIfDue(b, now);
    if (next !== b) {
      push(toBrand(`${first(b.creatorId)} didn't respond`, "Pick a replacement in one tap or take a full refund.", b.id, "warning"));
      push(toCreator(b.creatorId, "Request expired", `${b.brandName}'s request expired after 24 hours.`, b.id, "warning"));
    }
    const approved = E.autoApproveIfDue(next, now);
    if (approved !== next) {
      push(toBrand("Content auto-approved", `72 hours passed. Balance ${E.formatINR(approved.balancePaid)} charged via UPI mandate.`, b.id, "money"));
      push(toCreator(b.creatorId, "You've been paid", `${E.formatINR(E.creatorPayout(approved))} is on its way to your bank.`, b.id, "money"));
      next = approved;
    }
    const refunded = E.autoRefundIfDue(next, now);
    if (refunded !== next) {
      push(toBrand("Refund processed", `${E.formatINR(E.heldInEscrow(next))} returned to your payment method.`, b.id, "money"));
      next = refunded;
    }
    if (next !== b) changed = true;
    creditBack += creditReturned(b, next);
    return next;
  });
  if (!changed) return state;
  return {
    ...state,
    brand: creditBack ? { ...state.brand, credit: state.brand.credit + creditBack } : state.brand,
    bookings,
    notices: [...notices, ...state.notices],
  };
}

export function BookingProvider({
  children,
  initialRole,
}: {
  children: React.ReactNode;
  initialRole: Party;
}) {
  const [state, setState] = useState<DemoState>(load);
  const [role, setRole] = useState<Party>(initialRole);
  const [creatorId, setCreatorId] = useState(() => {
    const q = Number(new URLSearchParams(window.location.search).get("creator"));
    return creators.some((c) => c.id === q) ? q : 1;
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [banner, setBanner] = useState<Notice | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const seen = useRef(new Set(state.notices.map((n) => n.id)));

  const now = useCallback(() => Date.now() + stateRef.current.clockOffset, []);

  const commit = useCallback((next: DemoState) => {
    stateRef.current = next;
    setState(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage full or blocked — demo keeps working in memory */
    }
  }, []);

  const update = useCallback((fn: (s: DemoState) => DemoState) => commit(fn(stateRef.current)), [commit]);

  const toast = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = E.uid("t");
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const notify = useCallback(
    (drafts: NoticeDraft[]) => {
      if (!drafts.length) return;
      const at = Date.now() + stateRef.current.clockOffset;
      update((s) => ({
        ...s,
        notices: [...drafts.map((d) => ({ ...d, id: E.uid("n"), at, read: false })), ...s.notices].slice(0, 120),
      }));
    },
    [update],
  );

  // Cross-tab sync: open the brand app and the creator app side by side and they talk to each other.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      const next = e.newValue ? (JSON.parse(e.newValue) as DemoState) : seed();
      stateRef.current = next;
      setState(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Time-based rules run on load, every 30s, and after fast-forwarding.
  useEffect(() => {
    const tick = () => {
      const s = stateRef.current;
      const next = sweep(s, Date.now() + s.clockOffset);
      if (next !== s) commit(next);
    };
    tick();
    const t = window.setInterval(tick, 30000);
    return () => window.clearInterval(t);
  }, [commit, state.clockOffset]);

  // Push-style banner for new notices addressed to whoever is using the app right now.
  useEffect(() => {
    const fresh = state.notices.filter((n) => !seen.current.has(n.id));
    fresh.forEach((n) => seen.current.add(n.id));
    const mine = fresh.find((n) => n.to === role && (n.to === "brand" || n.creatorId === creatorId));
    if (mine && state.settings["Booking updates"] !== false) {
      setBanner(mine);
      const t = window.setTimeout(() => setBanner((b) => (b?.id === mine.id ? null : b)), 4200);
      return () => window.clearTimeout(t);
    }
  }, [state.notices, role, creatorId, state.settings]);

  const act: Ctx["act"] = useCallback(
    (id, fn, makeNotices) => {
      const s = stateRef.current;
      const b = s.bookings.find((x) => x.id === id);
      if (!b) {
        toast("Booking not found", "error");
        return false;
      }
      try {
        const at = Date.now() + s.clockOffset;
        const next = fn(b, at);
        const drafts = makeNotices ? makeNotices(next) : [];
        const credit = E.sum(next, "credit") - E.sum(b, "credit") + creditReturned(b, next);
        commit({
          ...s,
          brand: credit > 0 ? { ...s.brand, credit: s.brand.credit + credit } : s.brand,
          bookings: s.bookings.map((x) => (x.id === id ? next : x)),
          notices: [...drafts.map((d) => ({ ...d, id: E.uid("n"), at, read: false })), ...s.notices].slice(0, 120),
        });
        return true;
      } catch (err) {
        toast(err instanceof Error ? err.message : "Something went wrong", "error");
        return false;
      }
    },
    [commit, toast],
  );

  const completedTogether = useCallback(
    (cid: number) => stateRef.current.bookings.filter((b) => b.creatorId === cid && b.status === "completed").length,
    [],
  );

  const create: Ctx["create"] = useCallback(
    (input) => {
      const s = stateRef.current;
      try {
        const at = Date.now() + s.clockOffset;
        const b = E.createBooking(input, at);
        commit({
          ...s,
          brand: {
            ...s.brand,
            credit: s.brand.credit - b.creditApplied,
            welcomeOffer: input.welcomeOffer ? false : s.brand.welcomeOffer,
          },
          bookings: [b, ...s.bookings],
          notices: [
            {
              ...toCreator(
                b.creatorId,
                `New booking request · ${E.formatINR(b.creatorFee)}`,
                `${b.brandName} wants ${b.packageName} on ${fmtDate(b.shootDate)}. Respond within 24h.`,
                b.id,
                "money",
              ),
              id: E.uid("n"),
              at,
              read: false,
            },
            ...s.notices,
          ],
        });
        return b;
      } catch (err) {
        toast(err instanceof Error ? err.message : "Couldn't create booking", "error");
        return null;
      }
    },
    [commit, toast],
  );

  const replace: Ctx["replace"] = useCallback(
    (originalId, input) => {
      const s = stateRef.current;
      const original = s.bookings.find((b) => b.id === originalId);
      if (!original) return null;
      try {
        const at = Date.now() + s.clockOffset;
        const r = E.transferToReplacement(original, input, at);
        commit({
          ...s,
          bookings: [r.replacement, ...s.bookings.map((b) => (b.id === originalId ? r.original : b))],
          notices: [
            {
              ...toCreator(
                r.replacement.creatorId,
                `New booking request · ${E.formatINR(r.replacement.creatorFee)}`,
                `${r.replacement.brandName} wants ${r.replacement.packageName} on ${fmtDate(r.replacement.shootDate)}.`,
                r.replacement.id,
                "money",
              ),
              id: E.uid("n"),
              at,
              read: false,
            },
            ...s.notices,
          ],
        });
        return { booking: r.replacement, topUp: r.topUp };
      } catch (err) {
        toast(err instanceof Error ? err.message : "Couldn't switch creator", "error");
        return null;
      }
    },
    [commit, toast],
  );

  const markRead: Ctx["markRead"] = useCallback(
    (to, bookingId) =>
      update((s) => ({
        ...s,
        notices: s.notices.map((n) =>
          n.to === to && (to === "brand" || n.creatorId === creatorId) && (!bookingId || n.bookingId === bookingId)
            ? { ...n, read: true }
            : n,
        ),
      })),
    [update, creatorId],
  );

  const creatorBalance = useCallback((cid: number) => {
    const s = stateRef.current;
    const earned = s.bookings
      .filter((b) => b.creatorId === cid)
      .reduce((t, b) => t + E.sum(b, "payout") + E.sum(b, "cancellation_fee"), 0);
    const out = s.withdrawals.filter((w) => w.creatorId === cid).reduce((t, w) => t + w.amount, 0);
    return (BASE_BALANCE[cid] ?? 25000) + earned - out;
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      state,
      now,
      role,
      creatorId,
      setRole,
      setCreatorId,
      toasts,
      banner,
      dismissBanner: () => setBanner(null),
      toast,
      act,
      create,
      replace,
      update,
      notify,
      markRead,
      fastForward: (ms) => update((s) => ({ ...s, clockOffset: s.clockOffset + ms })),
      reset: () => {
        seen.current = new Set();
        commit(seed());
      },
      completedTogether,
      creatorBalance,
    }),
    [state, now, role, creatorId, toasts, banner, toast, act, create, replace, update, notify, markRead, commit, completedTogether, creatorBalance],
  );

  return <BookingContext.Provider value={value}>{children}</BookingContext.Provider>;
}

export const DAY_MS = DAY;

export function fmtDate(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function ago(at: number, now: number) {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return "now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export function left(ms: number) {
  if (ms <= 0) return "0m";
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h ? `${h}h ${m}m` : `${m}m`;
}

export function isoDay(offsetDays: number, from = Date.now()) {
  const d = new Date(from + offsetDays * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export { creatorName, first as firstName };
