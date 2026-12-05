/**
 * Admission capacity: per-role, per-city and per-category limits from the waitlist policy.
 * Each limit is an atomic counter; reserve() only increments while below the limit, so two
 * admins admitting at once can never exceed it.
 */
import { UserModel } from "../db/models.js";
import { store } from "../db/store.js";
import { CapacityCounterModel } from "../admin/models.js";
import { HttpError } from "./txn.js";

export type WaitlistPolicy = {
  /** Cities open for onboarding (lower-case). Empty = every city is open. */
  launchedCities: string[];
  maxCreatorsPerCity: Record<string, number>;
  maxBrandsPerCity: Record<string, number>;
  defaultMaxCreatorsPerCity: number | null;
  defaultMaxBrandsPerCity: number | null;
  roleCapacity: { creator: number | null; brand: number | null };
  /** Per creator niche / brand category (lower-case). */
  categoryLimits: Record<string, number>;
  invitationTtlHours: number;
  maxResends: number;
  batchSize: number;
};

export const DEFAULT_POLICY: WaitlistPolicy = {
  launchedCities: [],
  maxCreatorsPerCity: {},
  maxBrandsPerCity: {},
  defaultMaxCreatorsPerCity: null,
  defaultMaxBrandsPerCity: null,
  roleCapacity: { creator: null, brand: null },
  categoryLimits: {},
  invitationTtlHours: 72,
  maxResends: 3,
  batchSize: 25,
};

export async function getPolicy(): Promise<WaitlistPolicy> {
  const saved = await store.getSetting<Partial<WaitlistPolicy>>("waitlist.policy");
  return { ...DEFAULT_POLICY, ...(saved || {}), roleCapacity: { ...DEFAULT_POLICY.roleCapacity, ...(saved?.roleCapacity || {}) } };
}

export async function setPolicy(policy: WaitlistPolicy) {
  await store.setSetting("waitlist.policy", policy);
}

export function cityKeyOf(city?: string | null) {
  return String(city || "").split(",")[0].trim().toLowerCase();
}

export function isCityOpen(policy: WaitlistPolicy, cityKey: string) {
  if (!policy.launchedCities.length) return true;
  return policy.launchedCities.map((c) => c.toLowerCase()).includes(cityKey);
}

type Slot = { key: string; limit: number; filter: Record<string, unknown> };

function slotsFor(policy: WaitlistPolicy, role: "brand" | "creator", cityKey: string, category?: string): Slot[] {
  const slots: Slot[] = [];
  const approved = { role, applicationStatus: "approved" };
  const roleLimit = policy.roleCapacity[role];
  if (typeof roleLimit === "number") slots.push({ key: `role:${role}`, limit: roleLimit, filter: approved });
  if (cityKey) {
    const perCity = role === "creator" ? policy.maxCreatorsPerCity : policy.maxBrandsPerCity;
    const fallback = role === "creator" ? policy.defaultMaxCreatorsPerCity : policy.defaultMaxBrandsPerCity;
    const cityLimit = perCity[cityKey] ?? fallback;
    if (typeof cityLimit === "number") slots.push({ key: `city:${cityKey}:${role}`, limit: cityLimit, filter: { ...approved, cityKey } });
  }
  const cat = (category || "").toLowerCase();
  if (cat && typeof policy.categoryLimits[cat] === "number") {
    // Category counters only count admissions made through this mechanism (no stored category on users).
    slots.push({ key: `cat:${cat}:${role}`, limit: policy.categoryLimits[cat], filter: {} });
  }
  return slots;
}

async function ensureCounter(slot: Slot) {
  if (await CapacityCounterModel.exists({ key: slot.key })) return;
  const admitted = Object.keys(slot.filter).length ? await UserModel.countDocuments(slot.filter) : 0;
  try {
    await CapacityCounterModel.create({ key: slot.key, admitted, updatedAt: new Date().toISOString() });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
  }
}

/** Reserves one admission in every applicable limit, or none. Returns a release function. */
export async function reserveCapacity(role: "brand" | "creator", cityKey: string, category?: string) {
  const policy = await getPolicy();
  if (cityKey && !isCityOpen(policy, cityKey)) {
    throw new HttpError(409, `Onboarding is not open in ${cityKey} yet. Waitlist the user instead.`, "CITY_NOT_LAUNCHED");
  }
  const reserved: string[] = [];
  const release = async () => {
    for (const key of reserved) {
      await CapacityCounterModel.updateOne({ key, admitted: { $gt: 0 } }, { $inc: { admitted: -1 } });
    }
    reserved.length = 0;
  };
  for (const slot of slotsFor(policy, role, cityKey, category)) {
    await ensureCounter(slot);
    const result = await CapacityCounterModel.updateOne(
      { key: slot.key, admitted: { $lt: slot.limit } },
      { $inc: { admitted: 1 }, $set: { updatedAt: new Date().toISOString() } },
    );
    if (result.modifiedCount !== 1) {
      await release();
      throw new HttpError(409, `Capacity reached (${slot.key}, limit ${slot.limit}). Waitlist the user instead.`, "CAPACITY_REACHED");
    }
    reserved.push(slot.key);
  }
  return release;
}

export async function capacityOverview() {
  const policy = await getPolicy();
  const counters = await CapacityCounterModel.find().lean();
  return { policy, counters: counters.map((c) => ({ key: c.key as string, admitted: c.admitted as number })) };
}
