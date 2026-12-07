import type { BookingDeliverable, BookingTerms, CreatorProfile, DeliverableType } from "../db/types.js";

/** What a brand can ask for. `weight` is the price relative to one reel; `social` means it goes up on a social account. */
export const DELIVERABLES: Record<DeliverableType, { label: string; weight: number; social: boolean }> = {
  brand_video: { label: "Brand Video", weight: 1.5, social: false },
  collab_reel: { label: "Collab Reel", weight: 1, social: true },
  promotion: { label: "Promotion", weight: 0.5, social: true },
  story: { label: "Story", weight: 0.25, social: true },
  business_visit: { label: "Business Visit", weight: 0.75, social: true },
  product_review: { label: "Product Review", weight: 1, social: true },
  content_creation: { label: "Content Creation", weight: 1.25, social: false },
  other: { label: "Other", weight: 1, social: false },
};

export const DELIVERABLE_TYPES = Object.keys(DELIVERABLES) as DeliverableType[];

/** Merges repeats and drops empty lines. */
export function cleanDeliverables(list: BookingDeliverable[]) {
  const qty = new Map<DeliverableType, number>();
  for (const d of list) if (d.qty > 0) qty.set(d.type, Math.min(20, (qty.get(d.type) || 0) + Math.round(d.qty)));
  return DELIVERABLE_TYPES.filter((t) => qty.has(t)).map((type) => ({ type, qty: qty.get(type)! }));
}

/**
 * How many reels' worth of work this is. A creator's own story or UGC price replaces the default
 * weight when they set one.
 */
export function priceMultiplier(list: BookingDeliverable[], creator?: Pick<CreatorProfile, "priceValue" | "storyPrice" | "ugcPrice">) {
  const reel = creator?.priceValue || 0;
  const own = (price?: number) => (reel > 0 && price ? price / reel : null);
  const weight = (t: DeliverableType) =>
    (t === "story" && own(creator?.storyPrice)) || (t === "content_creation" && own(creator?.ugcPrice)) || DELIVERABLES[t].weight;
  const total = list.reduce((sum, d) => sum + weight(d.type) * d.qty, 0);
  return Math.max(0.25, Math.round(total * 100) / 100);
}

/** "2× Collab Reel + Story". */
export function deliverableSummary(list: BookingDeliverable[]) {
  return list.map((d) => `${d.qty > 1 ? `${d.qty}× ` : ""}${DELIVERABLES[d.type].label}`).join(" + ");
}

export const hasSocial = (list: BookingDeliverable[]) => list.some((d) => DELIVERABLES[d.type].social);

const plusDays = (iso: string, days: number) => {
  const t = new Date(`${iso}T00:00:00Z`).getTime();
  return Number.isFinite(t) ? new Date(t + days * 86400000).toISOString().slice(0, 10) : undefined;
};

/** Sensible starting terms, built from what the brand already said in the request. */
export function defaultTerms(b: {
  deliverables?: BookingDeliverable[];
  deliverable: string;
  contentPlan?: string;
  date: string;
  location: string;
  barterDetails?: string;
}): BookingTerms {
  const deliverables = b.deliverables?.length ? b.deliverables : [{ type: "collab_reel" as const, qty: 1 }];
  const social = hasSocial(deliverables);
  const plan = b.contentPlan || "creator";
  return {
    deliverables,
    publishOn: !social ? "none" : plan === "creator" ? "both" : plan === "brand" ? "brand" : "none",
    script: "brand",
    shooting: "creator",
    editing: plan === "raw" ? "brand" : "creator",
    equipment: "creator",
    rawFootage: plan === "raw",
    revisions: 1,
    deliveryDate: plusDays(b.date, 3),
    publishDate: social ? plusDays(b.date, 5) : undefined,
    approvalRequired: true,
    usageRights: "organic",
    usageMonths: 3,
    travel: /^remote\b/i.test(b.location) ? "none" : "creator",
    barterDetails: b.barterDetails,
  };
}
