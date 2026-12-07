import type { BookingDeliverable, Creator, DeliverableType, IconName, PaymentType } from "../../types";

/** Same list and weights as the server (server/src/services/deliverables.ts). */
export const DELIVERABLES: { id: DeliverableType; label: string; hint: string; icon: IconName; weight: number; social: boolean }[] = [
  { id: "collab_reel", label: "Collab Reel", hint: "Posted together", icon: "instagram", weight: 1, social: true },
  { id: "story", label: "Story", hint: "24-hour post", icon: "clock", weight: 0.25, social: true },
  { id: "promotion", label: "Promotion", hint: "Shout-out post", icon: "trending", weight: 0.5, social: true },
  { id: "product_review", label: "Product Review", hint: "Honest review", icon: "star", weight: 1, social: true },
  { id: "brand_video", label: "Brand Video", hint: "For your channels", icon: "camera", weight: 1.5, social: false },
  { id: "content_creation", label: "Content Creation", hint: "UGC, no posting", icon: "sparkles", weight: 1.25, social: false },
  { id: "business_visit", label: "Business Visit", hint: "Visit & feature", icon: "pin", weight: 0.75, social: true },
  { id: "other", label: "Other", hint: "Describe below", icon: "plus", weight: 1, social: false },
];

const byId = new Map(DELIVERABLES.map((d) => [d.id, d]));
export const deliverableLabel = (t: DeliverableType) => byId.get(t)?.label || t;
export const hasSocialDeliverable = (list: BookingDeliverable[]) => list.some((d) => byId.get(d.type)?.social);

/** "2× Collab Reel + Story". */
export const deliverableSummary = (list: BookingDeliverable[]) =>
  list.map((d) => `${d.qty > 1 ? `${d.qty}× ` : ""}${deliverableLabel(d.type)}`).join(" + ");

/** How many reels' worth of work this is (the creator's own story/UGC price wins when set). */
export function priceMultiplier(list: BookingDeliverable[], creator?: Pick<Creator, "priceValue" | "storyPrice" | "ugcPrice">) {
  const reel = creator?.priceValue || 0;
  const own = (price?: number) => (reel > 0 && price ? price / reel : null);
  const weight = (t: DeliverableType) =>
    (t === "story" && own(creator?.storyPrice)) || (t === "content_creation" && own(creator?.ugcPrice)) || byId.get(t)?.weight || 1;
  const total = list.reduce((sum, d) => sum + weight(d.type) * d.qty, 0);
  return Math.max(0.25, Math.round(total * 100) / 100);
}

export const PAYMENT_TYPES: { id: PaymentType; label: string; hint: string }[] = [
  { id: "paid", label: "Paid", hint: "Money only" },
  { id: "barter", label: "Barter", hint: "Product or service" },
  { id: "paid_barter", label: "Paid + Barter", hint: "Both" },
];
export const paymentTypeLabel = (p?: PaymentType) => PAYMENT_TYPES.find((x) => x.id === p)?.label || "Paid";

/** Durations offered in the form, in minutes. 0 = custom. */
export const DURATION_CHOICES: { mins: number; label: string }[] = [
  { mins: 30, label: "30 min" },
  { mins: 60, label: "1 hr" },
  { mins: 120, label: "2 hrs" },
  { mins: 180, label: "3 hrs" },
  { mins: 240, label: "Half day" },
  { mins: 480, label: "Full day" },
];
