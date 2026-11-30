import { config } from "../../config.js";
import {
  SOCIAL_SAMPLE_SIZE,
  computeEngagementRate,
  type PublicSocialAccount,
  type SocialMediaItem,
  type SocialMetrics,
} from "./types.js";

function youtubeApiKey() {
  return process.env.YOUTUBE_API_KEY || process.env.GOOGLE_API_KEY || "";
}

export function youtubeApiConfigured() {
  return Boolean(youtubeApiKey());
}

async function ytGet(path: string, params: Record<string, string>) {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  url.searchParams.set("key", youtubeApiKey());
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const response = await fetch(url);
  const data = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok) {
    throw new Error(data.error?.message || "YouTube Data API error");
  }
  return data;
}

function parseCompact(text?: string) {
  if (!text) return undefined;
  const value = Number(text.replace(/,/g, "").replace(/[^\d.]/g, ""));
  if (!value) return undefined;
  if (/billion/i.test(text) || /\bb\b/i.test(text)) return Math.round(value * 1_000_000_000);
  if (/million/i.test(text) || /\bm\b/i.test(text)) return Math.round(value * 1_000_000);
  if (/thousand/i.test(text) || /\bk\b/i.test(text)) return Math.round(value * 1_000);
  return Math.round(value);
}

/** Official YouTube Data API v3 (public channel + video stats only). */
export async function syncYouTubeDataApi(handle: string): Promise<{
  account: PublicSocialAccount;
  rawMedia: SocialMediaItem[];
}> {
  const clean = handle.replace(/^@/, "");
  const search = await ytGet("search", {
    part: "snippet",
    type: "channel",
    q: clean,
    maxResults: "1",
  });
  const channelId = search.items?.[0]?.snippet?.channelId || search.items?.[0]?.id?.channelId;
  if (!channelId) throw new Error("YouTube channel not found");

  const channels = await ytGet("channels", {
    part: "snippet,statistics,brandingSettings",
    id: channelId,
  });
  const channel = channels.items?.[0];
  if (!channel) throw new Error("YouTube channel not found");

  const snippet = channel.snippet || {};
  const stats = channel.statistics || {};
  const subscribersHidden = Boolean(stats.hiddenSubscriberCount);
  const followers = subscribersHidden
    ? null
    : Number.isFinite(Number(stats.subscriberCount))
      ? Number(stats.subscriberCount)
      : null;

  const searchVideos = await ytGet("search", {
    part: "snippet",
    channelId,
    order: "date",
    type: "video",
    maxResults: String(Math.min(SOCIAL_SAMPLE_SIZE, 12)),
  });
  const videoIds = (searchVideos.items || [])
    .map((item: any) => item.id?.videoId)
    .filter(Boolean)
    .join(",");

  let media: SocialMediaItem[] = [];
  if (videoIds) {
    const videos = await ytGet("videos", {
      part: "snippet,statistics",
      id: videoIds,
    });
    media = (videos.items || []).map((item: any) => ({
      providerMediaId: String(item.id),
      mediaType: "VIDEO",
      title: String(item.snippet?.title || "Video").slice(0, 120),
      caption: item.snippet?.description
        ? String(item.snippet.description).slice(0, 500)
        : undefined,
      thumbnail:
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        undefined,
      permalink: `https://www.youtube.com/watch?v=${item.id}`,
      publishedAt: item.snippet?.publishedAt ? String(item.snippet.publishedAt) : undefined,
      likeCount: Number.isFinite(Number(item.statistics?.likeCount))
        ? Number(item.statistics.likeCount)
        : null,
      commentCount: Number.isFinite(Number(item.statistics?.commentCount))
        ? Number(item.statistics.commentCount)
        : null,
      viewCount: Number.isFinite(Number(item.statistics?.viewCount))
        ? Number(item.statistics.viewCount)
        : null,
    }));
  }

  const likes = media.map((m) => m.likeCount).filter((v): v is number => v != null);
  const comments = media.map((m) => m.commentCount).filter((v): v is number => v != null);
  const views = media.map((m) => m.viewCount).filter((v): v is number => v != null);
  const avgLikes = likes.length
    ? Math.round(likes.reduce((a, b) => a + b, 0) / likes.length)
    : null;
  const avgComments = comments.length
    ? Math.round(comments.reduce((a, b) => a + b, 0) / comments.length)
    : null;
  const avgViews = views.length
    ? Math.round(views.reduce((a, b) => a + b, 0) / views.length)
    : null;

  const metrics: SocialMetrics = {
    followers,
    mediaCount: Number.isFinite(Number(stats.videoCount)) ? Number(stats.videoCount) : null,
    avgLikes,
    avgComments,
    avgViews,
    engagementRate: computeEngagementRate({
      followers,
      avgLikes,
      avgComments,
      sampleSize: media.length,
    }),
    sampleSize: media.length,
    lastSyncedAt: new Date().toISOString(),
    dataSource: "youtube_data_api",
  };

  const customUrl = snippet.customUrl || `@${clean}`;
  return {
    rawMedia: media,
    account: {
      platform: "youtube",
      providerAccountId: channelId,
      handle: customUrl.startsWith("@") ? customUrl : `@${customUrl}`,
      displayName: String(snippet.title || clean),
      profileUrl: `https://www.youtube.com/channel/${channelId}`,
      profilePictureUrl: snippet.thumbnails?.high?.url || snippet.thumbnails?.default?.url,
      biography: snippet.description ? String(snippet.description).slice(0, 500) : undefined,
      accountType: "channel",
      connectionStatus: "connected",
      ownershipVerified: false, // public Data API connect is not owner OAuth verification
      metrics,
      recentMedia: media.slice(0, 6),
      lastSyncedAt: metrics.lastSyncedAt,
      syncStatus: "ok",
    },
  };
}

/** Fallback public scrape when YouTube Data API key is not configured. */
export async function syncYouTubePublicScrape(handle: string): Promise<{
  account: PublicSocialAccount;
  rawMedia: SocialMediaItem[];
}> {
  const clean = handle.replace(/^@/, "");
  const response = await fetch(`https://www.youtube.com/@${encodeURIComponent(clean)}`, {
    headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "en" },
  });
  if (!response.ok) throw new Error("YouTube channel not found");
  const html = await response.text();
  const pick = (pattern: RegExp) => (html.match(pattern) || [])[1];
  const id = pick(/itemprop="identifier" content="([^"]+)"/);
  const name = pick(/itemprop="name" content="([^"]+)"/);
  if (!id || !name) throw new Error("YouTube channel not found");
  const followers =
    parseCompact(
      pick(/"subscriberCountText":\{"simpleText":"([^"]+)"/) ||
        pick(/"subscriberCountText":\{"accessibility":\{"accessibilityData":\{"label":"([^"]+)"/),
    ) ?? null;
  const avatar = pick(/itemprop="thumbnailUrl" href="([^"]+)"/);
  const media: SocialMediaItem[] = [];
  try {
    const rss = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`);
    if (rss.ok) {
      const xml = await rss.text();
      for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
        if (media.length >= 6) break;
        const block = match[1];
        const title = (block.match(/<title>([^<]+)<\/title>/) || [])[1];
        const url = (block.match(/<link rel="alternate" href="([^"]+)"/) || [])[1];
        const views = Number((block.match(/<media:statistics views="(\d+)"/) || [])[1]) || null;
        const thumbnail = (block.match(/<media:thumbnail url="([^"]+)"/) || [])[1];
        const publishedAt = (block.match(/<published>([^<]+)<\/published>/) || [])[1];
        if (title && url) {
          media.push({
            providerMediaId: url.split("v=")[1] || url,
            mediaType: "VIDEO",
            title: title.slice(0, 120),
            thumbnail,
            permalink: url,
            publishedAt,
            viewCount: views,
            likeCount: null,
            commentCount: null,
          });
        }
      }
    }
  } catch {
    /* optional */
  }
  const views = media.map((m) => m.viewCount).filter((v): v is number => v != null);
  const avgViews = views.length
    ? Math.round(views.reduce((a, b) => a + b, 0) / views.length)
    : null;
  const metrics: SocialMetrics = {
    followers,
    avgViews,
    avgLikes: null,
    avgComments: null,
    engagementRate: null,
    sampleSize: media.length,
    lastSyncedAt: new Date().toISOString(),
    dataSource: "youtube_public",
  };
  return {
    rawMedia: media,
    account: {
      platform: "youtube",
      providerAccountId: id,
      handle: `@${clean}`,
      displayName: name,
      profileUrl: `https://www.youtube.com/channel/${id}`,
      profilePictureUrl: avatar || undefined,
      connectionStatus: "connected",
      ownershipVerified: false,
      metrics,
      recentMedia: media,
      lastSyncedAt: metrics.lastSyncedAt,
      syncStatus: "ok",
    },
  };
}

export async function syncYouTube(handle: string) {
  if (youtubeApiConfigured()) return syncYouTubeDataApi(handle);
  void config; // keep config import used for future OAuth
  return syncYouTubePublicScrape(handle);
}
