import { Router } from "express";
import { z } from "zod";
import { store } from "../db/store.js";
import type { CreatorProfile } from "../db/types.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { compatibilityScore } from "../services/social/sync.js";
import { fail, ok, publicUser } from "../utils/http.js";

export const brandsRouter = Router();
brandsRouter.use(requireAuth);

function relativeTime(iso?: string) {
  if (!iso) return "";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "now";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function publicCreatorCard(creator: CreatorProfile, match: number | null) {
  const social = creator.socialSummary;
  const hasLiveSocial = Boolean(social?.lastSyncedAt || social?.ownershipVerified);
  return {
    id: creator.id,
    name: creator.name,
    handle: social?.handle || creator.handle,
    city: creator.city,
    niche: creator.niche,
    image: creator.image,
    price: creator.price,
    priceValue: creator.priceValue,
    available: creator.available,
    category: creator.category,
    tags: creator.tags,
    followers: hasLiveSocial
      ? social?.followersLabel || creator.followers || "N/A"
      : creator.followers || "N/A",
    followersCount: hasLiveSocial
      ? social?.followersCount ?? creator.followersCount ?? 0
      : creator.followersCount ?? 0,
    engagement: hasLiveSocial ? social?.engagementLabel || "N/A" : "N/A",
    views: hasLiveSocial ? social?.avgViewsLabel || "N/A" : "N/A",
    match: match,
    matchLabel: match != null ? `${match}%` : null,
    socialVerified: Boolean(social?.ownershipVerified),
    socialSummary: social
      ? {
          ownershipVerified: social.ownershipVerified,
          connectionStatus: social.connectionStatus,
          handle: social.handle,
          profileUrl: social.profileUrl,
          lastSyncedAt: social.lastSyncedAt,
          recentThumbnails: social.recentThumbnails || [],
        }
      : null,
  };
}

/** Brand home dashboard aggregates — powers BrandHomeV2 without hardcoded stats. */
brandsRouter.get("/dashboard", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const userId = req.user!.id;
    const [bookings, messages, prefs, campaigns, payments, deliverables] = await Promise.all([
      store.listBookings({ brandUserId: userId }),
      store.listMessages(userId),
      store.getPrefs(userId),
      store.listCampaigns(),
      store.listPaidPaymentsForBrand(userId),
      store.listDeliverables({ brandUserId: userId }),
    ]);

    const ownedCampaigns = campaigns.filter((c) => c.ownerUserId === userId);
    const pending = bookings.filter((b) => b.status === "pending");
    const active = bookings.filter((b) =>
      ["accepted", "on_the_way", "nearby", "arrived", "in_progress"].includes(b.status),
    );
    const upcoming = bookings.filter((b) =>
      ["accepted", "on_the_way", "nearby"].includes(b.status),
    );
    const completed = bookings.filter((b) => b.status === "completed");
    const unpaidAccepted = active.filter((b) => (b.paymentStatus || "unpaid") !== "paid");
    const unreadMessages = messages.reduce((sum, m) => sum + (m.unread || 0), 0);
    const pendingDeliverables = deliverables.filter((d) => d.status === "submitted");

    // Spending from verified paid payments only (never invent from unpaid bookings).
    const totalSpending = payments.reduce((sum, p) => sum + (p.amountPaise || 0) / 100, 0);

    const creatorIds = new Set(
      bookings.map((b) => b.creatorId).filter((id) => Number.isFinite(id)),
    );
    const company =
      (typeof req.user!.profile?.company === "string" && req.user!.profile.company) ||
      req.user!.name;

    const featured =
      ownedCampaigns.find((c) => c.status === "active") ||
      ownedCampaigns.find((c) => c.status === "applications") ||
      ownedCampaigns[0] ||
      null;

    const applications = (
      await Promise.all(
        pending.slice(0, 8).map(async (booking) => {
          const creator = await store.findCreator(booking.creatorId);
          return {
            bookingId: booking.id,
            creatorId: booking.creatorId,
            creatorName: booking.creatorName || creator?.name || "Creator",
            creatorImage: creator?.image || "",
            niche: creator?.niche || "",
            followers: creator?.socialSummary?.followersLabel || creator?.followers || "N/A",
            price: `₹${booking.price.toLocaleString("en-IN")}`,
            deliverable: booking.deliverable,
            campaignTitle: booking.deliverable,
            status: booking.status,
            match: creator
              ? compatibilityScore({
                  creator,
                  brandNiche: [String(req.user!.profile?.industry || "")].filter(Boolean),
                })
              : null,
            createdAt: booking.createdAt,
          };
        }),
      )
    ).filter(Boolean);

    const collaborating = (
      await Promise.all(
        active.slice(0, 12).map(async (booking) => {
          const creator = await store.findCreator(booking.creatorId);
          const statusLabel =
            booking.status === "in_progress"
              ? "Creating"
              : booking.status === "arrived" || booking.status === "nearby"
                ? "Awaiting"
                : booking.status === "accepted"
                  ? "Confirmed"
                  : "Active";
          return {
            creatorId: booking.creatorId,
            name: booking.creatorName || creator?.name || "Creator",
            image: creator?.image || "",
            status: statusLabel,
            bookingId: booking.id,
            presence: ["on_the_way", "nearby", "arrived", "in_progress"].includes(booking.status)
              ? "online"
              : "away",
          };
        }),
      )
    ).filter(Boolean);

    const attention: Array<{
      icon: string;
      title: string;
      detail: string;
      action: string;
      tone: string;
      flow: string;
      bookingId?: string;
    }> = [];
    if (pendingDeliverables.length) {
      attention.push({
        icon: "camera",
        title: `Review ${pendingDeliverables.length} submission${pendingDeliverables.length === 1 ? "" : "s"}`,
        detail: pendingDeliverables[0]?.title || "Deliverable awaiting review",
        action: "Review",
        tone: "lavender",
        flow: "submissions",
      });
    }
    if (pending.length) {
      attention.push({
        icon: "user",
        title: `${pending.length} booking request${pending.length === 1 ? "" : "s"}`,
        detail: pending[0]
          ? `${pending[0].creatorName || "Creator"} · ${pending[0].deliverable}`
          : "Awaiting creator response",
        action: "View",
        tone: "green",
        flow: "applications",
        bookingId: pending[0]?.id,
      });
    }
    if (unpaidAccepted.length) {
      attention.push({
        icon: "wallet",
        title: `Payment required · ${unpaidAccepted.length}`,
        detail: `${unpaidAccepted[0].creatorName || "Creator"} · ₹${unpaidAccepted[0].price.toLocaleString("en-IN")}`,
        action: "Pay",
        tone: "orange",
        flow: "payment",
        bookingId: unpaidAccepted[0].id,
      });
    }

    const activity: Array<{
      icon: string;
      title: string;
      detail: string;
      time: string;
      flow: string;
    }> = [];
    for (const booking of bookings.slice(0, 10)) {
      if (booking.status === "accepted") {
        activity.push({
          icon: "check",
          title: `${booking.creatorName || "Creator"} accepted your request`,
          detail: booking.deliverable,
          time: relativeTime(booking.createdAt),
          flow: "applications",
        });
      } else if (booking.status === "completed") {
        activity.push({
          icon: "camera",
          title: `Collaboration completed`,
          detail: `${booking.creatorName || "Creator"} · ${booking.deliverable}`,
          time: relativeTime(booking.completedAt || booking.createdAt),
          flow: "submissions",
        });
      } else if (booking.paymentStatus === "paid") {
        activity.push({
          icon: "wallet",
          title: "Payment received",
          detail: `${booking.deliverable} · ₹${booking.price.toLocaleString("en-IN")}`,
          time: relativeTime(booking.createdAt),
          flow: "payment",
        });
      }
    }
    for (const message of messages.slice(0, 6)) {
      if (message.unread > 0) {
        activity.push({
          icon: "message" as string,
          title: message.peerName || message.campaign || "New message",
          detail: message.preview,
          time: message.time || "",
          flow: "notifications",
        });
      }
    }

    // Performance: only first-party Orbitly aggregates — never fabricate social reach.
    const performance = {
      totalReach: null as number | null,
      reachLabel: "N/A",
      reachDeltaLabel: null as string | null,
      views: null as number | null,
      viewsLabel: "N/A",
      engagement: null as number | null,
      engagementLabel: "N/A",
      clicks: null as number | null,
      clicksLabel: "N/A",
      conversions: completed.length,
      conversionsLabel: String(completed.length),
      note: "Marketplace performance uses Orbitly booking data. Connect Brand Instagram for social reach.",
      series: [] as number[],
    };

    const brandSocial = publicUser(req.user!).profile?.social as Record<string, any> | undefined;
    const brandIg = brandSocial?.instagram;
    if (brandIg?.metrics?.followers != null || brandIg?.followers != null) {
      const followers = brandIg.metrics?.followers ?? brandIg.followers;
      performance.totalReach = followers;
      performance.reachLabel =
        followers >= 1_000_000
          ? `${Math.round((followers / 1_000_000) * 10) / 10}M`
          : followers >= 1000
            ? `${Math.round((followers / 1000) * 10) / 10}K`
            : String(followers);
      if (brandIg.metrics?.avgViews != null || brandIg.views != null) {
        const views = brandIg.metrics?.avgViews ?? brandIg.views;
        performance.views = views;
        performance.viewsLabel =
          views >= 1000 ? `${Math.round((views / 1000) * 10) / 10}K` : String(views);
      }
      if (brandIg.metrics?.engagementRate != null) {
        performance.engagement = brandIg.metrics.engagementRate;
        performance.engagementLabel = `${brandIg.metrics.engagementRate}%`;
      }
    }

    return ok(res, {
      brand: {
        ...publicUser(req.user!),
        displayName: company,
        initials:
          company
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() || "")
            .join("") || "BR",
      },
      stats: {
        activeBookings: active.length,
        pendingRequests: pending.length,
        upcomingCollaborations: upcoming.length,
        completedCollaborations: completed.length,
        activeCampaigns: ownedCampaigns.filter((c) => c.status === "active").length,
        totalCreators: creatorIds.size,
        savedCreators: prefs.savedCreatorIds?.length || 0,
        unreadMessages,
        totalSpending,
        pendingApprovals: pendingDeliverables.length + unpaidAccepted.length,
        pendingDeliverables: pendingDeliverables.length,
      },
      featuredCampaign: featured
        ? {
            id: featured.id,
            title: featured.title,
            brand: featured.brand,
            status: featured.status,
            progress: featured.progress || 0,
            creatorsConfirmed: featured.creatorsConfirmed || "0 confirmed",
            due: featured.due || "",
            deliverables: featured.deliverables,
            needsAttention: featured.needsAttention || null,
            image: null as string | null,
          }
        : null,
      attention,
      applications,
      collaborating,
      activity: activity.slice(0, 12),
      performance,
      recentBookings: bookings.slice(0, 8),
      recentMessages: messages.slice(0, 6),
      savedCreatorIds: prefs.savedCreatorIds || [],
      likedCreatorIds: prefs.likedCreatorIds || [],
    });
  } catch (error) {
    return fail(res, error);
  }
});

brandsRouter.get("/recommended-creators", async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "brand") return fail(res, new Error("Brands only"), 403);
    const query = z
      .object({
        limit: z.coerce.number().min(1).max(24).optional().default(6),
        niche: z.string().optional(),
        budgetMax: z.coerce.number().optional(),
      })
      .parse(req.query);

    const prefs = await store.getPrefs(req.user!.id);
    const industry =
      typeof req.user!.profile?.industry === "string" ? req.user!.profile.industry : "";
    const niches = [query.niche, industry].filter(Boolean) as string[];
    const list = await store.listCreators();

    const ranked = list
      .map((creator) => {
        const match = compatibilityScore({
          creator,
          brandNiche: niches,
          budgetMax: query.budgetMax,
          preferVerified: true,
        });
        return { creator, match };
      })
      .filter((row) => {
        // Prefer creators with some signal; still allow unverified but never seed-only fake match.
        if (prefs.savedCreatorIds?.includes(row.creator.id)) return true;
        return row.creator.available || Boolean(row.creator.socialSummary);
      })
      .sort((a, b) => {
        const av = a.match ?? -1;
        const bv = b.match ?? -1;
        if (bv !== av) return bv - av;
        return (b.creator.followersCount || 0) - (a.creator.followersCount || 0);
      })
      .slice(0, query.limit)
      .map(({ creator, match }) => publicCreatorCard(creator, match));

    return ok(res, {
      creators: ranked,
      scoring:
        "Compatibility = niche overlap (40) + budget fit (30) + verified social (20) + availability (10). Null when fewer than 2 signals. Not a success probability.",
    });
  } catch (error) {
    return fail(res, error);
  }
});
