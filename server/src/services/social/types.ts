/** Public social summary safe for Brand marketplace display (no tokens). */

export type SocialPlatform = "instagram" | "youtube" | "facebook" | "linkedin";

export type SocialConnectionStatus =
  | "manual"
  | "connected"
  | "verified"
  | "analytics_granted"
  | "sync_failed"
  | "disconnected";

export type SocialMediaItem = {
  providerMediaId: string;
  mediaType: string;
  title?: string;
  caption?: string;
  thumbnail?: string;
  permalink?: string;
  publishedAt?: string;
  likeCount?: number | null;
  commentCount?: number | null;
  viewCount?: number | null;
  reach?: number | null;
  shares?: number | null;
  saves?: number | null;
};

export type SocialMetrics = {
  followers?: number | null;
  following?: number | null;
  mediaCount?: number | null;
  avgLikes?: number | null;
  avgComments?: number | null;
  avgViews?: number | null;
  avgReach?: number | null;
  /** (avg likes + avg comments) / followers * 100 — null when insufficient data */
  engagementRate?: number | null;
  sampleSize?: number;
  postsPerWeek?: number | null;
  lastSyncedAt?: string;
  dataSource?: "instagram_graph" | "youtube_data_api" | "youtube_public" | "manual";
};

export type PublicSocialAccount = {
  platform: SocialPlatform;
  providerAccountId?: string;
  handle: string;
  displayName?: string;
  profileUrl?: string;
  profilePictureUrl?: string;
  biography?: string;
  accountType?: string;
  connectionStatus: SocialConnectionStatus;
  ownershipVerified: boolean;
  metrics: SocialMetrics;
  recentMedia: SocialMediaItem[];
  lastSyncedAt?: string;
  syncStatus?: "ok" | "stale" | "failed" | "pending";
};

export type CreatorSocialSummary = {
  primaryPlatform?: SocialPlatform;
  ownershipVerified: boolean;
  connectionStatus: SocialConnectionStatus;
  handle?: string;
  profileUrl?: string;
  followersCount?: number | null;
  followersLabel?: string | null;
  engagementRate?: number | null;
  engagementLabel?: string | null;
  avgViews?: number | null;
  avgViewsLabel?: string | null;
  lastSyncedAt?: string;
  recentThumbnails?: string[];
  accounts?: PublicSocialAccount[];
};

export const SOCIAL_SAMPLE_SIZE = 12;

/**
 * Engagement rate = average (likes + comments) per sampled post / followers × 100.
 * Returns null when followers or samples are missing — never invent zeros.
 */
export function computeEngagementRate(opts: {
  followers?: number | null;
  avgLikes?: number | null;
  avgComments?: number | null;
  sampleSize?: number;
}): number | null {
  const followers = opts.followers;
  if (!followers || followers <= 0) return null;
  if (!opts.sampleSize || opts.sampleSize < 1) return null;
  const likes = opts.avgLikes;
  const comments = opts.avgComments;
  if (likes == null && comments == null) return null;
  const engagement = (likes || 0) + (comments || 0);
  return Math.round((engagement / followers) * 1000) / 10;
}

export function formatCompactCount(n?: number | null): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  if (n >= 1_000_000) return `${Math.round((n / 1_000_000) * 10) / 10}M`;
  if (n >= 1_000) return `${Math.round((n / 1_000) * 10) / 10}K`;
  return String(Math.round(n));
}

export function stripSocialSecrets<T extends Record<string, unknown>>(account: T): T {
  const copy = { ...account };
  delete (copy as { accessToken?: string }).accessToken;
  delete (copy as { refreshToken?: string }).refreshToken;
  delete (copy as { tokenExpiresAt?: string }).tokenExpiresAt;
  return copy;
}
