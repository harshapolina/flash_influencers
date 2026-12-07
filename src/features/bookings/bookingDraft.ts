import type { AppLocation } from "../../lib/location";
import type { BookingDeliverable, BookingReference, ContentPlan, PaymentType } from "../../types";

/**
 * What the brand filled in on the Find Creators form. It drives matching and pre-fills the booking
 * request to whichever creator they pick, so nothing is asked twice.
 */
export type BookingDraft = {
  deliverables: BookingDeliverable[];
  count: number;
  remote: boolean;
  spot?: AppLocation | null;
  /** Schedule mode only; Instant is always today. */
  date?: string;
  time?: string;
  durationMins: number;
  budget: number;
  paymentType: PaymentType;
  barterDetails: string;
  brief: string;
  references: BookingReference[];
  contentPlan?: ContentPlan;
  // creator preferences
  niches: string[];
  platforms: string[];
  radiusKm: number;
  gender?: "female" | "male" | "other";
  languages: string[];
  minFollowers?: number;
  minEngagement?: number;
  audienceCity?: string;
};

const KEY = "orbitly.bookingDraft.v1";

export function loadDraft(): BookingDraft | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as BookingDraft;
    return d && Array.isArray(d.deliverables) ? d : null;
  } catch {
    return null;
  }
}

export function saveDraft(d: BookingDraft) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* storage full or blocked: the form still works */
  }
}

const SPOTS_KEY = "orbitly.savedSpots.v1";

/** Shoot spots the brand used before, newest first. */
export function loadSavedSpots(): AppLocation[] {
  try {
    const list = JSON.parse(localStorage.getItem(SPOTS_KEY) || "[]") as AppLocation[];
    return Array.isArray(list) ? list.filter((s) => typeof s?.lat === "number" && typeof s?.lon === "number") : [];
  } catch {
    return [];
  }
}

export function rememberSpot(spot: AppLocation) {
  const near = (a: AppLocation) => Math.abs(a.lat - spot.lat) < 0.0005 && Math.abs(a.lon - spot.lon) < 0.0005;
  const next = [spot, ...loadSavedSpots().filter((s) => !near(s))].slice(0, 4);
  try {
    localStorage.setItem(SPOTS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export const spotName = (s: AppLocation) => s.street || s.label || s.city || "Saved spot";
