import { nanoid } from "nanoid";
import { store } from "../../db/store.js";
import type { CreatorProfile } from "../../db/types.js";
import {
  formatCompactCount,
  stripSocialSecrets,
  type CreatorSocialSummary,
  type PublicSocialAccount,
  type SocialMediaItem,
} from "./types.js";

const syncLocks = new Set<string>();

export function toCreatorSocialSummary(
  accounts: PublicSocialAccount[],
): CreatorSocialSummary | undefined {
  if (!accounts.length) return undefined;
  const primary =
    accounts.find((a) => a.platform === "instagram" && a.ownershipVerified) ||
    accounts.find((a) => a.platform === "instagram") ||
    accounts[0];
  const followers = primary.metrics.followers ?? null;
  const engagement = primary.metrics.engagementRate ?? null;
  const avgViews = primary.metrics.avgViews ?? null;
  return {
    primaryPlatform: primary.platform,
    ownershipVerified: accounts.some((a) => a.ownershipVerified),
    connectionStatus: primary.connectionStatus,
    handle: primary.handle,
    profileUrl: primary.profileUrl,
    followersCount: followers,
    followersLabel: formatCompactCount(followers),
    engagementRate: engagement,
    engagementLabel: engagement != null ? `${engagement}%` : null,
    avgViews,
    avgViewsLabel: formatCompactCount(avgViews),
    lastSyncedAt: primary.lastSyncedAt,
    recentThumbnails: primary.recentMedia
      .map((m) => m.thumbnail)
      .filter((t): t is string => Boolean(t))
      .slice(0, 4),
    accounts: accounts.map((a) => stripSocialSecrets(a as unknown as Record<string, unknown>) as unknown as PublicSocialAccount),
  };
}

export async function persistSocialConnection(opts: {
  userId: string;
  account: PublicSocialAccount & { accessToken?: string; tokenExpiresAt?: string };
  media?: SocialMediaItem[];
}) {
  const lockKey = `${opts.userId}:${opts.account.platform}`;
  if (syncLocks.has(lockKey)) {
    return store.findUserById(opts.userId);
  }
  syncLocks.add(lockKey);
  try {
    const current = await store.findUserById(opts.userId);
    if (!current) throw new Error("User not found");

    const social = {
      ...((current.profile?.social as Record<string, unknown>) || {}),
    };
    // Store full account including token server-side only.
    social[opts.account.platform] = {
      ...opts.account,
      // Legacy FE fields
      platform: opts.account.platform,
      handle: opts.account.handle,
      name: opts.account.displayName || opts.account.handle,
      avatar: opts.account.profilePictureUrl,
      url: opts.account.profileUrl,
      followers: opts.account.metrics.followers ?? undefined,
      following: opts.account.metrics.following ?? undefined,
      posts: opts.account.metrics.mediaCount ?? undefined,
      views: opts.account.metrics.avgViews ?? undefined,
      viewRate: opts.account.metrics.engagementRate ?? undefined,
      topPosts: (opts.account.recentMedia || []).slice(0, 3).map((m) => ({
        title: m.title || m.caption || "Post",
        url: m.permalink || opts.account.profileUrl || "",
        thumbnail: m.thumbnail,
        views: m.viewCount ?? undefined,
      })),
      connectedAt: new Date().toISOString(),
      accessToken: opts.account.accessToken,
      tokenExpiresAt: opts.account.tokenExpiresAt,
      providerAccountId: opts.account.providerAccountId,
      ownershipVerified: opts.account.ownershipVerified,
      connectionStatus: opts.account.connectionStatus,
      metrics: opts.account.metrics,
      recentMedia: opts.account.recentMedia,
      lastSyncedAt: opts.account.lastSyncedAt,
      syncStatus: opts.account.syncStatus || "ok",
    };

    const user = await store.updateUser(opts.userId, {
      profile: { ...(current.profile || {}), social },
      updatedAt: new Date().toISOString(),
      ...(opts.account.profilePictureUrl && current.role === "creator"
        ? { avatarUrl: opts.account.profilePictureUrl }
        : {}),
    });

    await store.upsertSocialMetricsSnapshot({
      id: `sms-${opts.userId}-${opts.account.platform}`,
      userId: opts.userId,
      platform: opts.account.platform,
      providerAccountId: opts.account.providerAccountId || opts.account.handle,
      metrics: opts.account.metrics,
      sampleSize: opts.account.metrics.sampleSize || 0,
      updatedAt: new Date().toISOString(),
    });

    if (opts.media?.length) {
      await store.replaceSocialMediaContent(
        opts.userId,
        opts.account.platform,
        opts.media.map((m) => ({
          id: `smc-${nanoid(8)}`,
          userId: opts.userId,
          platform: opts.account.platform,
          ...m,
          updatedAt: new Date().toISOString(),
        })),
      );
    }

    // Denormalize onto CreatorProfile for Brand marketplace cards.
    if (current.role === "creator") {
      const linked = await store.findCreatorByUserId(opts.userId);
      if (linked) {
        const accounts = Object.values(social)
          .filter(Boolean)
          .map((raw) => normalizeStoredAccount(raw as Record<string, any>));
        const summary = toCreatorSocialSummary(accounts);
        const patch: Partial<CreatorProfile> = {
          socialSummary: summary,
        };
        if (summary?.followersLabel) {
          patch.followers = summary.followersLabel;
          patch.followersCount = summary.followersCount || linked.followersCount;
        }
        if (summary?.engagementLabel) patch.engagement = summary.engagementLabel;
        else if (summary?.engagementRate == null) patch.engagement = "N/A";
        if (summary?.avgViewsLabel) patch.views = summary.avgViewsLabel;
        else if (summary?.avgViews == null) patch.views = "N/A";
        if (opts.account.profilePictureUrl) patch.image = opts.account.profilePictureUrl;
        if (opts.account.handle) patch.handle = opts.account.handle;
        if (opts.account.displayName) patch.name = opts.account.displayName;
        await store.patchCreator(linked.id, patch);
      }
    }

    return user;
  } finally {
    syncLocks.delete(lockKey);
  }
}

export function normalizeStoredAccount(raw: Record<string, any>): PublicSocialAccount {
  if (raw.metrics && raw.connectionStatus) {
    return {
      platform: raw.platform,
      providerAccountId: raw.providerAccountId,
      handle: raw.handle,
      displayName: raw.displayName || raw.name,
      profileUrl: raw.profileUrl || raw.url,
      profilePictureUrl: raw.profilePictureUrl || raw.avatar,
      biography: raw.biography,
      accountType: raw.accountType,
      connectionStatus: raw.connectionStatus,
      ownershipVerified: Boolean(raw.ownershipVerified),
      metrics: raw.metrics,
      recentMedia: raw.recentMedia || [],
      lastSyncedAt: raw.lastSyncedAt || raw.connectedAt,
      syncStatus: raw.syncStatus || "ok",
    };
  }
  // Legacy shape
  return {
    platform: raw.platform,
    handle: raw.handle,
    displayName: raw.name,
    profileUrl: raw.url,
    profilePictureUrl: raw.avatar,
    connectionStatus: raw.accessToken ? "verified" : "connected",
    ownershipVerified: Boolean(raw.accessToken && raw.platform === "instagram"),
    metrics: {
      followers: raw.followers ?? null,
      following: raw.following ?? null,
      mediaCount: raw.posts ?? null,
      avgViews: raw.views ?? null,
      engagementRate: raw.viewRate ?? null,
      lastSyncedAt: raw.connectedAt,
      dataSource: raw.platform === "instagram" ? "instagram_graph" : "youtube_public",
    },
    recentMedia: (raw.topPosts || []).map((p: any, i: number) => ({
      providerMediaId: String(i),
      mediaType: "UNKNOWN",
      title: p.title,
      thumbnail: p.thumbnail,
      permalink: p.url,
      viewCount: p.views ?? null,
    })),
    lastSyncedAt: raw.connectedAt,
    syncStatus: "stale",
  };
}

export function publicAccountsFromUserProfile(profile: Record<string, unknown> | undefined) {
  const social = (profile?.social as Record<string, any>) || {};
  return Object.values(social)
    .filter(Boolean)
    .map((raw) =>
      stripSocialSecrets(
        normalizeStoredAccount(raw as Record<string, any>) as unknown as Record<string, unknown>,
      ),
    ) as unknown as PublicSocialAccount[];
}

/**
 * Compatibility score (0–100) from first-party Orbitly prefs only.
 * Not a campaign success probability. Returns null when too little signal.
 */
export function compatibilityScore(opts: {
  creator: CreatorProfile;
  brandNiche?: string[];
  budgetMax?: number;
  preferVerified?: boolean;
}): number | null {
  let score = 0;
  let signals = 0;
  const niches = (opts.brandNiche || []).map((n) => n.toLowerCase());
  if (niches.length) {
    signals += 1;
    const hay = `${opts.creator.niche} ${opts.creator.tags?.join(" ") || ""}`.toLowerCase();
    if (niches.some((n) => hay.includes(n))) score += 40;
    else score += 10;
  }
  if (typeof opts.budgetMax === "number" && opts.budgetMax > 0) {
    signals += 1;
    if (opts.creator.priceValue <= opts.budgetMax) score += 30;
    else if (opts.creator.priceValue <= opts.budgetMax * 1.25) score += 15;
  }
  if (opts.preferVerified !== false) {
    signals += 1;
    if (opts.creator.socialSummary?.ownershipVerified) score += 20;
    else if (opts.creator.socialSummary?.connectionStatus === "connected") score += 8;
  }
  if (opts.creator.available) {
    signals += 1;
    score += 10;
  }
  if (signals < 2) return null;
  return Math.min(100, Math.round(score));
}
