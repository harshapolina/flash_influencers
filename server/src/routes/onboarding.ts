import { Router } from "express";
import { z } from "zod";
import { store } from "../db/store.js";
import type { CreatorAvailability, CreatorProfile } from "../db/types.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { fail, ok, publicUser } from "../utils/http.js";
import { submitApplication, userCity } from "../services/applications.js";
import { cityKeyOf } from "../services/capacity.js";
import { applicationStatusOf } from "../services/accessPolicy.js";

/**
 * Profile keys the client may never write: social stats come only from the connect flow,
 * verification and review state only from the server.
 */
const RESERVED_PROFILE_KEYS = ["social", "verification", "verified", "admin", "withdrawn", "applicationStatus", "accountStatus", "requirementsMet"];

function sanitizeProfilePatch(patch: Record<string, unknown> | undefined) {
  if (!patch) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (RESERVED_PROFILE_KEYS.includes(key) || key.startsWith("$") || key.includes(".")) continue;
    clean[key] = value;
  }
  return clean;
}

/** Role can only change before the application is submitted. */
function roleLocked(user: { applicationStatus?: string }) {
  return !["draft", "withdrawn"].includes(user.applicationStatus || "draft");
}

export const onboardingRouter = Router();

onboardingRouter.use(requireAuth);

function parseSchedule(raw: unknown): CreatorAvailability | undefined {
  if (!raw) return undefined;
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object") return undefined;
    const data = parsed as Record<string, unknown>;
    return {
      workingDays: Array.isArray(data.workingDays)
        ? data.workingDays.map(Number).filter((n) => n >= 1 && n <= 7)
        : [1, 2, 3, 4, 5],
      startTime: typeof data.startTime === "string" ? data.startTime : "09:00",
      endTime: typeof data.endTime === "string" ? data.endTime : "18:00",
      leadTime: typeof data.leadTime === "string" ? data.leadTime : "3 days",
      sameDay: Boolean(data.sameDay),
    };
  } catch {
    return undefined;
  }
}

function formatPrice(value: number) {
  if (value >= 1000) return `₹${Math.round(value / 1000)}K`;
  return `₹${value}`;
}

async function promoteCreatorProfile(
  userId: string,
  name: string,
  profile: Record<string, unknown>,
) {
  const fields = (profile.fields || {}) as Record<string, string>;
  const availability = parseSchedule(fields["Availability:SCHEDULE"]);
  const existing = await store.findCreatorByUserId(userId);
  const priceRaw = fields["Pricing Preferences:AMOUNT"] || "";
  const priceValue = Number(String(priceRaw).replace(/[^\d]/g, "")) || existing?.priceValue || 18000;
  const handle =
    fields["Personal Information:DISPLAY NAME"] ||
    fields["Personal Information:HANDLE"] ||
    existing?.handle ||
    `@${name.toLowerCase().replace(/\s+/g, "")}`;
  const city =
    fields["Location Details:LOCATION"] ||
    fields["Location Details:CITY"] ||
    existing?.city ||
    "Mumbai";
  const niche =
    fields["Creator Category:CATEGORY"] ||
    fields["Content Categories:CATEGORIES"] ||
    existing?.niche ||
    "Creator";
  const image =
    (typeof profile.avatarUrl === "string" && profile.avatarUrl) ||
    existing?.image ||
    "https://images.unsplash.com/photo-1747264464985-2bc2e20c739e?crop=faces&fit=crop&w=800&h=1040&q=90";

  // Never wipe Instant / availability toggles on re-onboarding or profile sync.
  const nextAvailability: CreatorAvailability = {
    workingDays:
      availability?.workingDays ||
      existing?.availability?.workingDays || [1, 2, 3, 4, 5],
    startTime: availability?.startTime || existing?.availability?.startTime || "09:00",
    endTime: availability?.endTime || existing?.availability?.endTime || "18:00",
    leadTime: availability?.leadTime || existing?.availability?.leadTime || "3 days",
    sameDay:
      typeof availability?.sameDay === "boolean"
        ? availability.sameDay
        : typeof existing?.availability?.sameDay === "boolean"
          ? existing.availability.sameDay
          : false,
    dayOverrides: existing?.availability?.dayOverrides,
    personalBlocks: existing?.availability?.personalBlocks,
    googleCalendar: existing?.availability?.googleCalendar,
  };

  const creator: CreatorProfile = {
    id: existing?.id || (await store.nextCreatorId()),
    userId,
    name: fields["Personal Information:LEGAL NAME"] || fields["Personal Information:DISPLAY NAME"] || name,
    handle: handle.startsWith("@") ? handle : `@${handle}`,
    city: city.split(",")[0].trim(),
    niche,
    followers: existing?.followers || "12K",
    followersCount: existing?.followersCount || 12000,
    engagement: existing?.engagement || "4.5%",
    views: existing?.views || "18K",
    price: formatPrice(priceValue),
    priceValue,
    match: existing?.match || 86,
    image,
    available: typeof existing?.available === "boolean" ? existing.available : true,
    category: existing?.category || "influencer",
    tags: existing?.tags?.length ? existing.tags : niche.split(/[·,]/).map((t) => t.trim()).filter(Boolean).slice(0, 4),
    availability: nextAvailability,
  };

  await store.upsertCreatorProfile(creator);
  return creator;
}

onboardingRouter.patch("/progress", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        phase: z.enum(["common", "role"]).optional(),
        step: z.number().int().min(0).optional(),
        role: z.enum(["brand", "creator"]).optional(),
        profile: z.record(z.unknown()).optional(),
        answers: z.record(z.unknown()).optional(),
      })
      .parse(req.body);

    const current = await store.findUserById(req.user!.id);
    if (!current) throw new Error("User not found");
    if (body.role && body.role !== current.role && roleLocked(current)) {
      return fail(res, new Error("Your role can't be changed after you've applied."), 409);
    }

    let profile: Record<string, unknown> = { ...(current.profile || {}) };
    const profilePatch = sanitizeProfilePatch(body.profile);
    if (profilePatch) profile = { ...profile, ...profilePatch };
    if (body.answers) {
      const prev = (profile.answers as Record<string, unknown>) || {};
      profile = { ...profile, answers: { ...prev, ...body.answers } };
    }

    const fresh = await store.updateUser(req.user!.id, {
      ...(body.phase ? { onboardingPhase: body.phase } : {}),
      ...(typeof body.step === "number" ? { onboardingStep: body.step } : {}),
      ...(body.role ? { role: body.role } : {}),
      profile,
      updatedAt: new Date().toISOString(),
    });

    return ok(res, { user: publicUser(fresh!) });
  } catch (error) {
    return fail(res, error);
  }
});

onboardingRouter.post("/complete", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        role: z.enum(["brand", "creator"]).optional(),
        profile: z.record(z.unknown()).optional(),
      })
      .parse(req.body ?? {});

    const current = await store.findUserById(req.user!.id);
    if (!current) throw new Error("User not found");

    if (body.role && body.role !== current.role && roleLocked(current)) {
      return fail(res, new Error("Your role can't be changed after you've applied."), 409);
    }
    const role = body.role || current.role;
    const profilePatch = sanitizeProfilePatch(body.profile);
    const profile = profilePatch ? { ...(current.profile || {}), ...profilePatch } : current.profile || {};
    const city = userCity({ city: current.city, profile } as never);

    // Email verification is a real approval requirement, so it's only set by the OTP/Google flows.
    let fresh = await store.updateUser(req.user!.id, {
      role,
      profile,
      onboardingDone: true,
      ...(city ? { city: city.split(",")[0].trim(), cityKey: cityKeyOf(city) } : {}),
      updatedAt: new Date().toISOString(),
    });

    await store.ensurePrefs(req.user!.id);

    if (role === "creator" && fresh) {
      await promoteCreatorProfile(fresh.id, fresh.name, profile);
    }

    // Finishing onboarding submits the application into the review queue.
    if (fresh && applicationStatusOf(fresh) === "draft") {
      await submitApplication(fresh, req);
      fresh = (await store.findUserById(fresh.id)) ?? fresh;
    }

    return ok(res, { user: publicUser(fresh!) });
  } catch (error) {
    return fail(res, error);
  }
});
