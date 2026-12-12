import {
  BookingModel,
  ChatLineModel,
  ChatMessageModel,
  UserModel,
  lean,
} from "../db/models.js";
import type { Booking, CreatorProfile } from "../db/types.js";
import { AVATAR_ROUTE } from "./avatars.js";

type SocialAccount = {
  platform: "instagram" | "youtube";
  handle?: string;
  avatar?: string;
  followers?: number;
  views?: number;
  viewRate?: number;
};

type CreatorUser = {
  id: string;
  emailVerified?: boolean;
  avatarUrl?: string;
  profile?: { social?: Record<string, SocialAccount> };
};

export type GeoPoint = { lat: number; lon: number };

export function distanceKm(a: GeoPoint, b: GeoPoint) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatCount(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(value);
}

/** Loads the real accounts behind creator profiles (keyed by user id). */
export async function loadCreatorUsers(userIds: string[]) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Map<string, CreatorUser>();
  const users = (await UserModel.find({ id: { $in: ids } }).lean()).map((u) => lean<CreatorUser>(u));
  return new Map(users.map((user) => [user.id, user]));
}

/** Replaces stock profile data with what the creator's connected accounts report. */
export function withLiveSocial<T extends CreatorProfile>(creator: T, user?: CreatorUser) {
  const social = Object.values(user?.profile?.social || {}).filter(Boolean) as SocialAccount[];
  const platforms = social.map((account) => account.platform);
  if (!social.length) {
    return { ...creator, platforms, socialVerified: false };
  }
  const instagram = social.find((account) => account.platform === "instagram");
  const followersCount = social.reduce((sum, account) => sum + (account.followers || 0), 0);
  const rates = social.map((account) => account.viewRate || 0).filter(Boolean);
  const viewRate = rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10 : 0;
  const views = social.reduce((sum, account) => sum + (account.views || 0), 0);
  // A photo the creator uploaded themselves wins over the social-network picture.
  const uploaded = user?.avatarUrl?.startsWith(AVATAR_ROUTE) ? user.avatarUrl : "";
  const cover = creator.coverImages?.[0] || "";
  const image = cover || uploaded || social.find((account) => account.avatar)?.avatar || user?.avatarUrl || creator.image;
  return {
    ...creator,
    image,
    handle: instagram?.handle || social[0].handle || creator.handle,
    followersCount: followersCount || creator.followersCount,
    followers: followersCount ? formatCount(followersCount) : creator.followers,
    engagement: viewRate ? `${viewRate}%` : creator.engagement,
    views: views ? formatCount(views) : creator.views,
    platforms,
    socialVerified: true,
  };
}

/** Median minutes a creator takes to answer the other side of a chat. */
async function replyMinutesByUser(userIds: string[]) {
  const result = new Map<string, number>();
  if (!userIds.length) return result;
  const gaps = new Map<string, number[]>();
  const collect = (lines: { thread: string; sender: string; at: string }[]) => {
    const byThread = new Map<string, typeof lines>();
    for (const line of lines) {
      const list = byThread.get(line.thread) || [];
      list.push(line);
      byThread.set(line.thread, list);
    }
    for (const thread of byThread.values()) {
      thread.sort((a, b) => a.at.localeCompare(b.at));
      for (let i = 1; i < thread.length; i += 1) {
        const prev = thread[i - 1];
        const line = thread[i];
        if (!userIds.includes(line.sender) || prev.sender === line.sender) continue;
        const minutes = (Date.parse(line.at) - Date.parse(prev.at)) / 60000;
        if (!Number.isFinite(minutes) || minutes < 0 || minutes > 7 * 24 * 60) continue;
        const list = gaps.get(line.sender) || [];
        list.push(minutes);
        gaps.set(line.sender, list);
      }
    }
  };
  const threadIds = await ChatMessageModel.distinct("threadId", { senderUserId: { $in: userIds } });
  if (threadIds.length) {
    const messages = await ChatMessageModel.find({ threadId: { $in: threadIds } }).lean();
    collect(messages.map((m: any) => ({ thread: m.threadId, sender: m.senderUserId, at: m.createdAt })));
  }
  const threadKeys = await ChatLineModel.distinct("threadKey", { senderUserId: { $in: userIds } });
  if (threadKeys.length) {
    const lines = await ChatLineModel.find({ threadKey: { $in: threadKeys } }).lean();
    collect(lines.map((l: any) => ({ thread: `line:${l.threadKey}`, sender: l.senderUserId, at: l.createdAt })));
  }
  for (const [userId, list] of gaps) {
    list.sort((a, b) => a - b);
    result.set(userId, Math.max(1, Math.round(list[Math.floor(list.length / 2)])));
  }
  return result;
}

/** Share of decided booking requests a creator accepted (null until they have any). */
function reliabilityFor(creatorId: number, bookings: Booking[]) {
  const decided = bookings.filter(
    (b) => b.creatorId === creatorId && b.status !== "pending",
  );
  if (!decided.length) return null;
  const kept = decided.filter((b) => ["accepted", "in_progress", "completed"].includes(b.status));
  return Math.round((kept.length / decided.length) * 100);
}

export type MatchRequest = {
  center: GeoPoint | null;
  radiusKm: number;
  budget: number;
  count: number;
  niches: string[];
  platforms: string[];
  /** Creator preferences. Missing creator data never excludes anyone; a clear mismatch does. */
  gender?: string;
  languages?: string[];
  minFollowers?: number;
  minEngagement?: number;
  audienceCity?: string;
};

/** Hard preference filters: drops creators whose profile clearly doesn't fit. */
export function passesPreferences(
  c: Pick<CreatorProfile, "followersCount" | "engagement" | "gender" | "languages" | "audienceCities" | "city">,
  r: Pick<MatchRequest, "gender" | "languages" | "minFollowers" | "minEngagement" | "audienceCity">,
) {
  if (r.minFollowers && (c.followersCount || 0) < r.minFollowers) return false;
  if (r.minEngagement) {
    const rate = parseFloat(String(c.engagement || "").replace(/[^d.]/g, "")) || 0;
    if (rate < r.minEngagement) return false;
  }
  if (r.gender && c.gender && c.gender !== r.gender) return false;
  const langs = (r.languages || []).map((l) => l.toLowerCase());
  if (langs.length && c.languages?.length && !c.languages.some((l) => langs.includes(l.toLowerCase()))) return false;
  const city = r.audienceCity?.trim().toLowerCase();
  if (city) {
    const places = [...(c.audienceCities || []), c.city || ""].map((p) => p.toLowerCase());
    if ((c.audienceCities?.length || c.city) && !places.some((p) => p && (p.includes(city) || city.includes(p)))) return false;
  }
  return true;
}

export async function scoreCreators<T extends CreatorProfile & { lat?: number; lon?: number }>(
  creators: T[],
  request: MatchRequest,
) {
  const users = await loadCreatorUsers(creators.map((c) => c.userId || ""));
  const replyMinutes = await replyMinutesByUser([...users.keys()]);
  const bookings = (await BookingModel.find({ creatorId: { $in: creators.map((c) => c.id) } }).lean()).map(
    (b) => lean<Booking>(b),
  );
  const niches = request.niches.map((n) => n.toLowerCase());
  const platforms = request.platforms.map((p) => p.toLowerCase());
  const perCreatorBudget = request.budget / Math.max(1, request.count);

  return creators.map((raw) => {
    const user = raw.userId ? users.get(raw.userId) : undefined;
    const creator = withLiveSocial(raw, user);
    const hasCoords = typeof raw.lat === "number" && typeof raw.lon === "number";
    const distance =
      request.center && hasCoords
        ? Math.round(distanceKm(request.center, { lat: raw.lat!, lon: raw.lon! }) * 10) / 10
        : null;
    const reliability = reliabilityFor(raw.id, bookings);
    const reply = user ? replyMinutes.get(user.id) ?? null : null;

    const reasons: string[] = [];
    const creatorTopics = [creator.niche, ...(creator.tags || [])].join(" ").toLowerCase();
    const nicheHit = niches.length ? niches.some((n) => creatorTopics.includes(n)) : false;
    const nicheScore = niches.length ? (nicheHit ? 30 : 8) : 20;
    if (nicheHit) reasons.push("Niche fit");

    const proximityScore =
      distance === null ? 6 : Math.max(0, 20 * (1 - distance / Math.max(1, request.radiusKm)));
    if (distance !== null && distance <= request.radiusKm / 2) reasons.push("Close by");

    const price = creator.priceValue || 0;
    const budgetScore = !price ? 12 : price <= perCreatorBudget ? 20 : 20 * (perCreatorBudget / price);
    if (price && price <= perCreatorBudget) reasons.push("Within budget");

    const rate = parseFloat(String(creator.engagement || "").replace(/[^\d.]/g, "")) || 0;
    const audienceScore = Math.min(15, (rate / 10) * 15);
    if (rate >= 5) reasons.push("Strong engagement");

    const platformHit = platforms.length
      ? creator.platforms.some((p) => platforms.includes(p))
      : creator.platforms.length > 0;
    const platformScore = platformHit ? 10 : creator.platforms.length ? 3 : 2;
    if (platformHit) reasons.push("On your platform");

    const reliabilityScore = reliability === null ? 3 : (reliability / 100) * 5;
    const langs = (request.languages || []).map((l) => l.toLowerCase());
    if (langs.length && creator.languages?.some((l) => langs.includes(l.toLowerCase()))) reasons.push("Speaks your language");
    if (request.audienceCity && creator.audienceCities?.length) reasons.push("Audience in your city");

    const match = Math.min(
      99,
      Math.round(nicheScore + proximityScore + budgetScore + audienceScore + platformScore + reliabilityScore),
    );

    return {
      ...creator,
      match,
      distanceKm: distance,
      lat: hasCoords ? raw.lat : undefined,
      lon: hasCoords ? raw.lon : undefined,
      replyMinutes: reply,
      reliability,
      verified: Boolean(user?.emailVerified && creator.socialVerified),
      matchReasons: reasons,
    };
  });
}
