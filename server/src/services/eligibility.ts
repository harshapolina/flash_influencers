/** Marketplace eligibility of creator catalog rows, checked against their owners' accounts. */
import { UserModel, lean } from "../db/models.js";
import type { CreatorProfile, User } from "../db/types.js";
import { config } from "../config.js";
import { isBrandEligible, isCreatorEligible } from "./accessPolicy.js";

/**
 * Keeps creators whose account is approved, active and verified. Catalog rows without an
 * account (seed data) only appear when ALLOW_SEED_CATALOG is on (development default).
 */
export async function filterEligibleCreators<T extends CreatorProfile>(creators: T[]) {
  const ids = [...new Set(creators.map((c) => c.userId).filter((id): id is string => Boolean(id)))];
  const users = ids.length ? (await UserModel.find({ id: { $in: ids } }).lean()).map((u) => lean<User>(u)) : [];
  const byId = new Map(users.map((u) => [u.id, u]));
  return creators.filter((c) => (c.userId ? isCreatorEligible(byId.get(c.userId)) : config.allowSeedCatalog));
}

export async function creatorEligible(creator: CreatorProfile) {
  if (!creator.userId) return config.allowSeedCatalog;
  const owner = lean<User | null>(await UserModel.findOne({ id: creator.userId }).lean());
  return isCreatorEligible(owner);
}

export async function brandEligible(userId: string | undefined) {
  if (!userId) return false;
  const brand = lean<User | null>(await UserModel.findOne({ id: userId }).lean());
  return isBrandEligible(brand);
}
