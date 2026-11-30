import { config } from "../../config.js";
import {
  SOCIAL_SAMPLE_SIZE,
  computeEngagementRate,
  type PublicSocialAccount,
  type SocialMediaItem,
  type SocialMetrics,
} from "./types.js";

async function igGet(url: string) {
  const response = await fetch(url);
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok) {
    throw new Error(data.error?.message || data.error_message || "Instagram API error");
  }
  return data;
}

function mediaFromItems(items: Record<string, any>[]): SocialMediaItem[] {
  return items.map((item) => ({
    providerMediaId: String(item.id),
    mediaType: String(item.media_type || "IMAGE"),
    title: String(item.caption || "Post").slice(0, 80),
    caption: item.caption ? String(item.caption).slice(0, 500) : undefined,
    thumbnail: String(item.thumbnail_url || item.media_url || "") || undefined,
    permalink: item.permalink ? String(item.permalink) : undefined,
    publishedAt: item.timestamp ? String(item.timestamp) : undefined,
    likeCount: Number.isFinite(Number(item.like_count)) ? Number(item.like_count) : null,
    commentCount: Number.isFinite(Number(item.comments_count))
      ? Number(item.comments_count)
      : null,
    viewCount: null,
    reach: null,
  }));
}

async function enrichViews(
  items: SocialMediaItem[],
  accessToken: string,
  graphHost: "graph.instagram.com" | "graph.facebook.com",
) {
  for (const item of items) {
    if (!["VIDEO", "REELS"].includes(item.mediaType)) continue;
    try {
      const insights = await igGet(
        `https://${graphHost}/v21.0/${item.providerMediaId}/insights?metric=views&access_token=${encodeURIComponent(accessToken)}`,
      );
      const views =
        Number(insights?.data?.[0]?.values?.[0]?.value || insights?.data?.[0]?.total_value?.value) ||
        null;
      item.viewCount = views;
    } catch {
      /* views not available for this media */
    }
  }
}

function metricsFromMedia(
  followers: number | null | undefined,
  media: SocialMediaItem[],
  dataSource: SocialMetrics["dataSource"],
): SocialMetrics {
  const sample = media.slice(0, SOCIAL_SAMPLE_SIZE);
  const likes = sample.map((m) => m.likeCount).filter((v): v is number => v != null);
  const comments = sample.map((m) => m.commentCount).filter((v): v is number => v != null);
  const views = sample.map((m) => m.viewCount).filter((v): v is number => v != null);
  const avgLikes = likes.length
    ? Math.round(likes.reduce((a, b) => a + b, 0) / likes.length)
    : null;
  const avgComments = comments.length
    ? Math.round(comments.reduce((a, b) => a + b, 0) / comments.length)
    : null;
  const avgViews = views.length
    ? Math.round(views.reduce((a, b) => a + b, 0) / views.length)
    : null;

  let postsPerWeek: number | null = null;
  const dated = sample
    .map((m) => (m.publishedAt ? Date.parse(m.publishedAt) : NaN))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  if (dated.length >= 2) {
    const spanDays = Math.max(1, (dated[dated.length - 1] - dated[0]) / 86_400_000);
    postsPerWeek = Math.round((dated.length / spanDays) * 7 * 10) / 10;
  }

  return {
    followers: followers ?? null,
    avgLikes,
    avgComments,
    avgViews,
    engagementRate: computeEngagementRate({
      followers,
      avgLikes,
      avgComments,
      sampleSize: sample.length,
    }),
    sampleSize: sample.length,
    postsPerWeek,
    lastSyncedAt: new Date().toISOString(),
    dataSource,
  };
}

/** Instagram Login / Instagram API with Instagram Login */
export async function syncInstagramApiAccount(
  accessToken: string,
  expiresIn?: number,
): Promise<{
  account: PublicSocialAccount & { accessToken: string; tokenExpiresAt?: string };
  rawMedia: SocialMediaItem[];
}> {
  const profile = await igGet(
    `https://graph.instagram.com/v21.0/me?fields=user_id,username,name,account_type,profile_picture_url,followers_count,follows_count,media_count,biography&access_token=${encodeURIComponent(accessToken)}`,
  );
  const username = String(profile.username || "");
  if (!username) throw new Error("Instagram did not return this account.");

  const mediaRes = await igGet(
    `https://graph.instagram.com/v21.0/me/media?fields=id,caption,media_type,thumbnail_url,media_url,permalink,like_count,comments_count,timestamp&limit=${SOCIAL_SAMPLE_SIZE}&access_token=${encodeURIComponent(accessToken)}`,
  ).catch(() => ({ data: [] }));
  const media = mediaFromItems(Array.isArray(mediaRes.data) ? mediaRes.data : []);
  await enrichViews(media, accessToken, "graph.instagram.com");

  const followers = Number.isFinite(Number(profile.followers_count))
    ? Number(profile.followers_count)
    : null;
  const metrics = metricsFromMedia(followers, media, "instagram_graph");
  metrics.following = Number.isFinite(Number(profile.follows_count))
    ? Number(profile.follows_count)
    : null;
  metrics.mediaCount = Number.isFinite(Number(profile.media_count))
    ? Number(profile.media_count)
    : null;

  return {
    rawMedia: media,
    account: {
      platform: "instagram",
      providerAccountId: String(profile.user_id || profile.id || ""),
      handle: `@${username}`,
      displayName: String(profile.name || username),
      profileUrl: `https://www.instagram.com/${username}/`,
      profilePictureUrl: profile.profile_picture_url
        ? String(profile.profile_picture_url)
        : undefined,
      biography: profile.biography ? String(profile.biography) : undefined,
      accountType: profile.account_type ? String(profile.account_type) : undefined,
      connectionStatus: "verified",
      ownershipVerified: true,
      metrics,
      recentMedia: media.slice(0, 6),
      lastSyncedAt: metrics.lastSyncedAt,
      syncStatus: "ok",
      accessToken,
      tokenExpiresAt: expiresIn
        ? new Date(Date.now() + expiresIn * 1000).toISOString()
        : undefined,
    },
  };
}

/** Meta unified / Facebook Login with assigned Instagram professional accounts */
export async function syncInstagramUnifiedAccount(accessToken: string): Promise<{
  account: PublicSocialAccount & { accessToken: string };
  rawMedia: SocialMediaItem[];
}> {
  const assigned = await igGet(
    `https://graph.facebook.com/v21.0/me/assigned_instagram_accounts?fields=id,username,name,profile_picture_url,followers_count,follows_count,media_count,biography&access_token=${encodeURIComponent(accessToken)}`,
  );
  const row = (Array.isArray(assigned.data) ? assigned.data[0] : null) as Record<string, any> | null;
  if (!row?.id) {
    throw new Error(
      "Instagram did not share an account. Approve the Instagram professional account on the Meta screen.",
    );
  }
  const igId = String(row.id);
  const mediaRes = await igGet(
    `https://graph.facebook.com/v21.0/${igId}/media?fields=id,caption,media_type,thumbnail_url,media_url,permalink,like_count,comments_count,timestamp&limit=${SOCIAL_SAMPLE_SIZE}&access_token=${encodeURIComponent(accessToken)}`,
  ).catch(() => ({ data: [] }));
  const media = mediaFromItems(Array.isArray(mediaRes.data) ? mediaRes.data : []);
  await enrichViews(media, accessToken, "graph.facebook.com");

  const followers = Number.isFinite(Number(row.followers_count)) ? Number(row.followers_count) : null;
  const metrics = metricsFromMedia(followers, media, "instagram_graph");
  metrics.following = Number.isFinite(Number(row.follows_count)) ? Number(row.follows_count) : null;
  metrics.mediaCount = Number.isFinite(Number(row.media_count)) ? Number(row.media_count) : null;
  const username = String(row.username || igId);

  return {
    rawMedia: media,
    account: {
      platform: "instagram",
      providerAccountId: igId,
      handle: `@${username}`,
      displayName: String(row.name || username),
      profileUrl: `https://www.instagram.com/${username}/`,
      profilePictureUrl: row.profile_picture_url ? String(row.profile_picture_url) : undefined,
      biography: row.biography ? String(row.biography) : undefined,
      accountType: "PROFESSIONAL",
      connectionStatus: "verified",
      ownershipVerified: true,
      metrics,
      recentMedia: media.slice(0, 6),
      lastSyncedAt: metrics.lastSyncedAt,
      syncStatus: "ok",
      accessToken,
    },
  };
}

export function instagramConfigured() {
  return Boolean(config.instagram.appId && config.instagram.appSecret && config.instagram.configId);
}
