import { Router } from "express";
import { travelTimesTo } from "../services/routing.js";
import { nanoid } from "nanoid";
import { z } from "zod";
import { store } from "../db/store.js";
import {
  buildMonthAgenda,
  isCreatorFreeOnDate,
  parseIsoDate,
  startOfDay,
  toIsoDate,
} from "../services/availability.js";
import { optionalAuth, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { fail, ok, publicUser } from "../utils/http.js";
import { scoreCreators, loadCreatorUsers, withLiveSocial, passesPreferences } from "../services/matching.js";
import type { CreatorProfile } from "../db/types.js";
import { can, requireCapability, restrictionMessage } from "../services/accessPolicy.js";
import { creatorEligible, filterEligibleCreators } from "../services/eligibility.js";
import { readAvatar } from "../services/avatars.js";
import { trackRecordFor } from "../services/trackRecord.js";
import { priceLabel } from "../utils/price.js";

export const creatorsRouter = Router();

creatorsRouter.get("/", optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const q = z
      .object({
        query: z.string().optional().default(""),
        category: z.enum(["all", "influencer", "ugc", "affiliate"]).optional().default("all"),
        city: z.string().optional().default("All"),
        niche: z.string().optional().default("For you"),
        minFollowers: z.coerce.number().optional().default(0),
        maxFollowers: z.coerce.number().optional().default(10_000_000),
        availableOnly: z
          .union([z.literal("true"), z.literal("false"), z.boolean()])
          .optional()
          .transform((v) => v === true || v === "true"),
        savedOnly: z
          .union([z.literal("true"), z.literal("false"), z.boolean()])
          .optional()
          .transform((v) => v === true || v === "true"),
        sort: z.enum(["match", "followers", "price"]).optional().default("match"),
        date: z.string().optional(),
        bookingMode: z.enum(["instant", "scheduled"]).optional(),
      })
      .parse(req.query);

    if (req.user?.role === "brand" && !can(req.user, "marketplace.search")) {
      return res.status(403).json({ error: restrictionMessage(req.user), code: "ACCOUNT_RESTRICTED" });
    }
    const prefs = req.user ? await store.getPrefs(req.user.id) : null;
    // Only approved, active, verified creators are listed (seed rows only in development).
    let list = await filterEligibleCreators(await store.listCreators());
    const search = q.query.trim().toLowerCase();
    const targetDate = q.date ? parseIsoDate(q.date) : startOfDay(new Date());
    const mode = q.bookingMode || (q.availableOnly || q.niche === "available now" ? "instant" : undefined);
    const allBookings =
      q.availableOnly || q.niche === "available now" || q.date || mode
        ? await store.listBookingsForCreators(list.map((c) => c.id))
        : [];

    list = list.filter((c) => {
      if (search && !`${c.name} ${c.city} ${c.niche} ${c.handle}`.toLowerCase().includes(search)) {
        return false;
      }
      if (q.savedOnly) {
        const ids = [...(prefs?.likedCreatorIds ?? []), ...(prefs?.savedCreatorIds ?? [])];
        if (!ids.includes(c.id)) return false;
      }
      if (q.category !== "all" && c.category !== q.category) return false;
      if (
        q.city &&
        q.city !== "All" &&
        q.niche !== "Nearby" &&
        (c.city || "").toLowerCase() !== q.city.toLowerCase()
      ) {
        return false;
      }
      if ((c.followersCount ?? 0) < q.minFollowers || (c.followersCount ?? 0) > q.maxFollowers) {
        return false;
      }

      const creatorBookings = allBookings.filter((b) => b.creatorId === c.id);
      const needsFreeCheck = Boolean(q.availableOnly || q.date || q.niche === "available now" || mode);
      if (needsFreeCheck && targetDate) {
        const free = isCreatorFreeOnDate(c, targetDate, creatorBookings, {
          mode: mode === "scheduled" ? "scheduled" : "instant",
        });
        if (!free) return false;
      }

      if (q.niche && q.niche !== "For you") {
        const niche = q.niche.toLowerCase();
        if (niche === "nearby") {
          const here = String(
            (req.user?.profile as { location?: { city?: string }; fields?: Record<string, string> } | undefined)
              ?.location?.city ||
              (req.user?.profile as { fields?: Record<string, string> } | undefined)?.fields?.[
                "Location Details:CITY"
              ] ||
              "",
          ).toLowerCase();
          if (here) return (c.city || "").toLowerCase() === here;
          return ["Mumbai", "Pune"].includes(c.city || "");
        }
        if (niche === "available now") {
          return isCreatorFreeOnDate(c, startOfDay(new Date()), creatorBookings, { mode: "instant" });
        }
        const tags = Array.isArray(c.tags) ? c.tags : [];
        if (
          !tags.some((t) => String(t).toLowerCase() === niche) &&
          !(c.niche || "").toLowerCase().includes(niche)
        ) {
          return false;
        }
      }
      return true;
    });

    list.sort((a, b) => {
      if (q.sort === "followers") return b.followersCount - a.followersCount;
      if (q.sort === "price") return a.priceValue - b.priceValue;
      return b.match - a.match;
    });

    const owners = await loadCreatorUsers(list.map((c) => c.userId || ""));
    // Only real creator accounts with a connected social profile: no seed or placeholder profiles.
    const live = list
      .filter((c) => Boolean(c.userId))
      .map((c) => withLiveSocial(c, owners.get(c.userId!)))
      .filter((c) => c.socialVerified);
    return ok(res, {
      creators: live,
      total: live.length,
      likedIds: prefs?.likedCreatorIds ?? [],
      savedIds: prefs?.savedCreatorIds ?? [],
    });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.get("/match", requireAuth, requireCapability("marketplace.search"), async (req: AuthedRequest, res) => {
  try {
    const list = (value: unknown) =>
      String(value || "")
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
    const q = z
      .object({
        mode: z.enum(["instant", "schedule"]).optional().default("instant"),
        date: z.string().optional(),
        radiusKm: z.coerce.number().min(1).max(500).optional().default(25),
        budget: z.coerce.number().min(0).optional().default(50000),
        count: z.coerce.number().min(1).max(50).optional().default(5),
        lat: z.coerce.number().optional(),
        lon: z.coerce.number().optional(),
        niches: z.string().optional(),
        platforms: z.string().optional(),
        gender: z.enum(["female", "male", "other"]).optional(),
        languages: z.string().max(200).optional(),
        minFollowers: z.coerce.number().min(0).max(100_000_000).optional(),
        minEngagement: z.coerce.number().min(0).max(100).optional(),
        audienceCity: z.string().max(80).optional(),
      })
      .parse(req.query);
    const prefs = {
      gender: q.gender,
      languages: list(q.languages),
      minFollowers: q.minFollowers,
      minEngagement: q.minEngagement,
      audienceCity: q.audienceCity,
    };

    const saved = (req.user?.profile as { location?: { lat?: number; lon?: number; city?: string; label?: string } } | undefined)
      ?.location;
    const center =
      typeof q.lat === "number" && typeof q.lon === "number" && Number.isFinite(q.lat) && Number.isFinite(q.lon)
        ? { lat: q.lat, lon: q.lon }
        : typeof saved?.lat === "number" && typeof saved?.lon === "number"
          ? { lat: saved.lat, lon: saved.lon }
          : null;

    const mode = q.mode === "schedule" ? "scheduled" : "instant";
    const targetDate = (q.date && parseIsoDate(q.date)) || startOfDay(new Date());
    // Only read creators around the brand (indexed box a bit wider than the radius, so the
    // "nearest outside your radius" hint still works), and only their bookings.
    const searchKm = Math.min(500, Math.max(q.radiusKm * 3, q.radiusKm + 50));
    const nearby = await store.listCreatorsNear(center, searchKm);
    const all = (await filterEligibleCreators(nearby)) as (CreatorProfile & { lat?: number; lon?: number })[];
    const bookings = await store.listBookingsForCreators(all.map((c) => c.id));
    // Only real creator accounts (skip seed-only rows), for instant and scheduled alike.
    const candidates = all.filter((c) => Boolean(c.userId));
    const free = candidates.filter((c) =>
      isCreatorFreeOnDate(
        c,
        targetDate,
        bookings.filter((b) => b.creatorId === c.id),
        { mode },
      ),
    );
    let scored = await scoreCreators(free, {
      center,
      radiusKm: q.radiusKm,
      budget: q.budget,
      count: q.count,
      niches: list(q.niches),
      platforms: list(q.platforms),
      ...prefs,
    });
    // Live profiles only: a creator must have connected Instagram or YouTube to be found.
    scored = scored.filter((c) => c.socialVerified && passesPreferences(c, prefs));
    const byMatchThenDistance = (a: (typeof scored)[number], b: (typeof scored)[number]) =>
      b.match - a.match || (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9);
    // The brand's radius is a hard limit. Creators without a known location can't be
    // shown to be inside it, so they're left out when we know where the brand is.
    // If nobody is inside, the client offers "schedule" or "increase radius" instead.
    const matched = scored
      .filter((c) => {
        if (!center) return true;
        return c.distanceKm !== null && c.distanceKm <= q.radiusKm;
      })
      .sort(byMatchThenDistance);
    const radiusExpanded = false;

    // Uber-style dispatch: real road travel time to the brand for the closest creators (one router
    // call), then Instant ranks by who arrives first; Schedule keeps best match first.
    const ROUTED = 25;
    const withEta: (typeof matched[number] & { etaMin: number | null; roadKm: number | null; etaSource?: string })[] = matched.map(
      (c) => ({ ...c, etaMin: null, roadKm: null }),
    );
    if (center) {
      const routable = withEta
        .filter((c) => typeof c.lat === "number" && typeof c.lon === "number")
        .sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9))
        .slice(0, ROUTED);
      const times = await travelTimesTo(center, routable.map((c) => ({ lat: c.lat!, lon: c.lon! })));
      routable.forEach((c, i) => {
        c.etaMin = times[i].etaMin;
        c.roadKm = times[i].roadKm;
        c.etaSource = times[i].source;
      });
      if (mode === "instant")
        withEta.sort((a, b) => (a.etaMin ?? 1e9) - (b.etaMin ?? 1e9) || b.match - a.match);
    }

    const replies = matched
      .map((c) => c.replyMinutes)
      .filter((v): v is number => typeof v === "number");
    const nearestOutside = scored
      .filter((c) => c.distanceKm !== null && c.distanceKm > q.radiusKm)
      .sort((a, b) => a.distanceKm! - b.distanceKm!)[0];

    return ok(res, {
      center: center ? { ...center, label: saved?.label || saved?.city || "" } : null,
      radiusKm: q.radiusKm,
      radiusExpanded,
      creators: withEta,
      total: withEta.length,
      sortedBy: center && mode === "instant" ? "arrival" : "match",
      availableTotal: free.length,
      verified: matched.filter((c) => c.verified).length,
      topMatch: matched[0]?.match ?? null,
      avgReplyMinutes: replies.length
        ? Math.round(replies.reduce((a, b) => a + b, 0) / replies.length)
        : null,
      nearestOutsideKm: nearestOutside?.distanceKm ?? null,
    });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.get("/me", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const creator = await store.findCreatorByUserId(req.user!.id);
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);
    return ok(res, { creator });
  } catch (error) {
    return fail(res, error);
  }
});

/** The creator's lowest acceptable price (null clears it, back to half the listed price). */
creatorsRouter.patch("/me/pricing", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const amount = z.number().int().min(100).max(10_000_000);
    const body = z
      .object({
        /** Reel price: the listed price brands book at. */
        priceValue: amount.min(500).optional(),
        storyPrice: amount.nullable().optional(),
        ugcPrice: amount.nullable().optional(),
        minPrice: amount.nullable().optional(),
      })
      .parse(req.body);
    const creator = await store.findCreatorByUserId(req.user!.id);
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);
    const list = body.priceValue ?? creator.priceValue;
    const set: Partial<typeof creator> = {};
    const unset: string[] = [];
    if (body.priceValue != null) {
      set.priceValue = body.priceValue;
      set.price = priceLabel(body.priceValue);
    }
    for (const key of ["storyPrice", "ugcPrice"] as const) {
      if (body[key] === null) unset.push(key);
      else if (body[key] != null) set[key] = body[key];
    }
    if (body.minPrice !== undefined) {
      if (body.minPrice === null) unset.push("minPrice");
      else if (body.minPrice > list)
        return fail(res, new Error(`Your minimum can't be above your reel price of ₹${list.toLocaleString("en-IN")}`), 400);
      else set.minPrice = body.minPrice;
    } else if (creator.minPrice && creator.minPrice > list) {
      // Lowering the reel price below the minimum brings the minimum down with it.
      set.minPrice = list;
    }
    const updated = await store.updateCreatorPricing(creator.id, set, unset);
    if (body.priceValue != null) {
      const user = await store.findUserById(req.user!.id);
      if (user) {
        const fields = { ...((user.profile?.fields as Record<string, string>) || {}), "Pricing Preferences:AMOUNT": String(body.priceValue) };
        await store.updateUser(user.id, { profile: { ...user.profile, fields }, updatedAt: new Date().toISOString() });
      }
    }
    return ok(res, { creator: updated });
  } catch (error) {
    return fail(res, error);
  }
});

/** Edit profile: display name, handle, city and portfolio link. Saved on the account (what the
 * creator's own screens read) and on the creator card brands search. */
creatorsRouter.patch("/me/profile", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const parsed = z
      .object({
        name: z.string().trim().min(2, "Name needs at least 2 letters").max(60).optional(),
        handle: z
          .string()
          .trim()
          .max(31)
          .regex(/^@?[a-zA-Z0-9._]{2,30}$/, "Handles use letters, numbers, dots and underscores")
          .optional(),
        city: z.string().trim().min(2, "City needs at least 2 letters").max(60).optional(),
        portfolio: z.union([z.literal(""), z.string().trim().url("Portfolio must be a full link (https://…)").max(300)]).optional(),
      })
      .safeParse(req.body);
    // Send the first readable reason (e.g. "Handles use letters…"), not a generic "Validation failed".
    if (!parsed.success) return fail(res, new Error(parsed.error.issues[0]?.message || "Check your details"), 400);
    const body = parsed.data;
    if (body.portfolio && !/^https?:\/\//i.test(body.portfolio)) {
      return fail(res, new Error("Portfolio must start with http:// or https://"), 400);
    }
    const user = await store.findUserById(req.user!.id);
    const creator = await store.findCreatorByUserId(req.user!.id);
    if (!user || !creator) return fail(res, new Error("Creator profile not found"), 404);

    const handle = body.handle ? `@${body.handle.replace(/^@/, "")}` : undefined;
    const fields = { ...((user.profile?.fields as Record<string, string>) || {}) };
    if (body.name) fields["Personal Information:DISPLAY NAME"] = body.name;
    if (handle) fields["Personal Information:CREATOR USERNAME"] = handle;
    if (body.city) fields["Location Details:LOCATION"] = body.city;
    if (body.portfolio !== undefined) {
      if (body.portfolio) fields["Content Portfolio:LINK"] = body.portfolio;
      else delete fields["Content Portfolio:LINK"];
    }
    const fresh = await store.updateUser(user.id, {
      ...(body.name ? { name: body.name } : {}),
      profile: { ...user.profile, fields },
      updatedAt: new Date().toISOString(),
    });

    const set: Partial<CreatorProfile> = {};
    if (body.name) set.name = body.name;
    if (handle) set.handle = handle;
    if (body.city) set.city = body.city;
    const updated = Object.keys(set).length ? await store.updateCreatorPricing(creator.id, set) : creator;
    return ok(res, { creator: updated, user: publicUser(fresh!) });
  } catch (error) {
    return fail(res, error);
  }
});

/** Details brands filter by: gender, languages and where the audience is. */
creatorsRouter.patch("/me/details", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({
        gender: z.enum(["female", "male", "other"]).nullable().optional(),
        languages: z.array(z.string().min(2).max(30)).max(10).optional(),
        audienceCities: z.array(z.string().min(2).max(60)).max(5).optional(),
      })
      .parse(req.body);
    const creator = await store.findCreatorByUserId(req.user!.id);
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);
    const set: Partial<typeof creator> = {};
    const unset: string[] = [];
    if (body.gender === null) unset.push("gender");
    else if (body.gender) set.gender = body.gender;
    if (body.languages) set.languages = [...new Set(body.languages.map((l) => l.trim()))];
    if (body.audienceCities) set.audienceCities = [...new Set(body.audienceCities.map((c) => c.trim()))];
    const updated = await store.updateCreatorPricing(creator.id, set, unset);
    return ok(res, { creator: updated });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.patch("/me/location", requireAuth, requireCapability("location.share"), async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({
        city: z.string().min(1).max(120),
        label: z.string().min(1).max(240).optional(),
        lat: z.number().finite().optional(),
        lon: z.number().finite().optional(),
        /** GPS uncertainty in metres, when the device reports it. */
        accuracy: z.number().finite().nonnegative().max(100_000).optional(),
      })
      .parse(req.body);
    const creator = await store.updateCreatorLocation(req.user!.id, {
      city: body.city,
      lat: body.lat,
      lon: body.lon,
      accuracy: body.accuracy,
    });
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);

    const user = await store.findUserById(req.user!.id);
    if (user) {
      const fields = {
        ...((user.profile?.fields as Record<string, string>) || {}),
        "Location Details:LOCATION": body.label || body.city,
      };
      await store.updateUser(user.id, {
        profile: { ...user.profile, fields },
        updatedAt: new Date().toISOString(),
      });
    }

    return ok(res, { creator });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.get("/me/availability-calendar", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const q = z
      .object({
        month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      })
      .parse(req.query);
    const creator = await store.findCreatorByUserId(req.user!.id);
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);
    const [year, month] = (q.month || toIsoDate(new Date()).slice(0, 7)).split("-").map(Number);
    const cursor = startOfDay(new Date(year, month - 1, 1));
    const bookings = await store.listBookings({ creatorId: creator.id });
    const days = buildMonthAgenda(cursor, creator.availability, bookings);
    const openDays = days.filter((d) => d.status === "open").length;
    const busyDays = days.filter((d) => d.status !== "open" && d.status !== "closed").length;
    return ok(res, {
      creator,
      month: `${year}-${String(month).padStart(2, "0")}`,
      days,
      summary: {
        openDays,
        busyDays,
        closedDays: days.filter((d) => d.status === "closed").length,
        googleConnected: Boolean(creator.availability?.googleCalendar?.connected),
      },
    });
  } catch (error) {
    return fail(res, error);
  }
});

creatorsRouter.patch("/me/availability", requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.user!.role !== "creator") return fail(res, new Error("Creators only"), 403);
    const body = z
      .object({
        available: z.boolean().optional(),
        sameDay: z.boolean().optional(),
        leadTime: z.string().optional(),
        workingDays: z.array(z.number().int().min(1).max(7)).optional(),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
        dayOverrides: z.record(z.enum(["available", "unavailable"])).optional(),
        toggleDate: z
          .object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            status: z.enum(["available", "unavailable"]).optional(),
          })
          .optional(),
        addPersonalBlock: z
          .object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            title: z.string().min(2).max(80),
            time: z.string().optional(),
          })
          .optional(),
        removePersonalBlockId: z.string().optional(),
        googleCalendarAction: z.enum(["connect", "disconnect", "sync"]).optional(),
      })
      .parse(req.body);

    const existing = await store.findCreatorByUserId(req.user!.id);
    if (!existing) return fail(res, new Error("Creator profile not found"), 404);

    let dayOverrides = {
      ...(existing.availability?.dayOverrides || {}),
      ...(body.dayOverrides || {}),
    };
    if (body.toggleDate) {
      const iso = body.toggleDate.date;
      const date = parseIsoDate(iso);
      const wd = date ? (date.getDay() === 0 ? 7 : date.getDay()) : 1;
      const weeklyOpen = (existing.availability?.workingDays || [1, 2, 3, 4, 5]).includes(wd);
      const currentlyOpen =
        dayOverrides[iso] === "available"
          ? true
          : dayOverrides[iso] === "unavailable"
            ? false
            : weeklyOpen;
      const next =
        body.toggleDate.status || (currentlyOpen ? "unavailable" : "available");
      if ((next === "available" && weeklyOpen) || (next === "unavailable" && !weeklyOpen)) {
        const { [iso]: _removed, ...rest } = dayOverrides;
        dayOverrides = rest;
      } else {
        dayOverrides = { ...dayOverrides, [iso]: next };
      }
    }

    let personalBlocks = [...(existing.availability?.personalBlocks || [])];
    if (body.addPersonalBlock) {
      personalBlocks.push({
        id: `blk_${nanoid(8)}`,
        date: body.addPersonalBlock.date,
        title: body.addPersonalBlock.title,
        time: body.addPersonalBlock.time,
      });
      dayOverrides = { ...dayOverrides, [body.addPersonalBlock.date]: "unavailable" };
    }
    if (body.removePersonalBlockId) {
      personalBlocks = personalBlocks.filter((b) => b.id !== body.removePersonalBlockId);
    }

    let googleCalendar = existing.availability?.googleCalendar;
    if (body.googleCalendarAction === "connect") {
      googleCalendar = {
        connected: true,
        email: req.user!.email,
        connectedAt: new Date().toISOString(),
        lastSyncedAt: new Date().toISOString(),
        // No real Google sync yet, so nothing is marked busy from the calendar.
        busyDates: [],
      };
    } else if (body.googleCalendarAction === "disconnect") {
      googleCalendar = undefined;
    } else if (body.googleCalendarAction === "sync") {
      if (!googleCalendar?.connected) {
        return fail(res, new Error("Connect Google Calendar first"), 400);
      }
      googleCalendar = {
        ...googleCalendar,
        lastSyncedAt: new Date().toISOString(),
        busyDates: [],
      };
    }

    const creator = await store.updateCreatorAvailability(req.user!.id, {
      available: body.available,
      sameDay: body.sameDay,
      leadTime: body.leadTime,
      workingDays: body.workingDays,
      startTime: body.startTime,
      endTime: body.endTime,
      dayOverrides,
      personalBlocks,
      googleCalendar: body.googleCalendarAction === "disconnect" ? null : googleCalendar,
    });
    if (!creator) return fail(res, new Error("Creator profile not found"), 404);

    // Keep onboarding schedule field in sync for profile reads.
    const user = await store.findUserById(req.user!.id);
    if (user) {
      const fields = {
        ...((user.profile?.fields as Record<string, string>) || {}),
        "Availability:SCHEDULE": JSON.stringify({
          workingDays: creator.availability?.workingDays,
          startTime: creator.availability?.startTime,
          endTime: creator.availability?.endTime,
          leadTime: creator.availability?.leadTime,
          sameDay: creator.availability?.sameDay,
        }),
      };
      await store.updateUser(user.id, {
        profile: { ...user.profile, fields },
        updatedAt: new Date().toISOString(),
      });
    }

    return ok(res, { creator });
  } catch (error) {
    return fail(res, error);
  }
});

// Track record (shoots done, brands worked with, past promotions) from real bookings.
creatorsRouter.get("/:id/track-record", optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return fail(res, new Error("Invalid creator"), 400);
    return ok(res, { trackRecord: await trackRecordFor(id) });
  } catch (error) {
    return fail(res, error);
  }
});

// Public profile photos (see services/avatars.ts). Declared before "/:id" so it isn't taken as an id.
creatorsRouter.get("/avatar/:file", async (req, res) => {
  try {
    const { buf, type } = await readAvatar(String(req.params.file));
    res.setHeader("Content-Type", type);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(buf);
  } catch {
    res.status(404).end();
  }
});

creatorsRouter.get("/:id", optionalAuth, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const creator = await store.findCreator(id);
  if (!creator) return fail(res, new Error("Creator not found"), 404);
  // Hidden from search (busy, paused…) but already talking to this brand: they can still see the profile.
  const inTouch = req.user ? (await store.listMessages(req.user.id)).some((m) => m.peerCreatorId === id) : false;
  if (creator.userId !== req.user?.id && !inTouch && !(await creatorEligible(creator))) {
    return fail(res, new Error("Creator not found"), 404);
  }
  const prefs = req.user ? await store.getPrefs(req.user.id) : null;
  const owner = creator.userId ? (await loadCreatorUsers([creator.userId])).get(creator.userId) : undefined;
  return ok(res, {
    creator: withLiveSocial(creator, owner),
    liked: prefs?.likedCreatorIds.includes(id) ?? false,
    saved: prefs?.savedCreatorIds.includes(id) ?? false,
  });
});

creatorsRouter.post("/:id/like", requireAuth, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const prefs = await store.toggleArrayId(req.user!.id, "likedCreatorIds", id);
  return ok(res, { likedIds: prefs.likedCreatorIds, liked: prefs.likedCreatorIds.includes(id) });
});

creatorsRouter.post("/:id/save", requireAuth, async (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const prefs = await store.toggleArrayId(req.user!.id, "savedCreatorIds", id);
  return ok(res, { savedIds: prefs.savedCreatorIds, saved: prefs.savedCreatorIds.includes(id) });
});
