import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { config } from "../config.js";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { verifyGoogleIdToken } from "../services/googleAuth.js";
import { sendOtpEmail } from "../services/mail.js";
import { fail, ok, publicUser } from "../utils/http.js";
import { audit } from "../admin/audit.js";
import { cityKeyOf } from "../services/capacity.js";
import { refreshVerificationFlags } from "../services/verification.js";
import {
  generateOtp,
  hashOtp,
  hashPassword,
  issueUserToken,
  verifyPassword,
} from "../utils/crypto.js";

export const authRouter = Router();

// 10 tries per 15 minutes per IP on each sign-in route; OTP sends are tighter.
const signInLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });
const otpSendLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 5 });

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["brand", "creator"]),
});

authRouter.post("/register", signInLimit, async (req, res) => {
  try {
    const body = registerSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();
    const existing = await store.findUserByEmail(email);
    if (existing) return fail(res, new Error("Email already registered"), 409);

    const now = new Date().toISOString();
    const user = {
      id: nanoid(),
      name: body.name.trim(),
      email,
      passwordHash: await hashPassword(body.password),
      authProvider: "password" as const,
      role: body.role,
      emailVerified: false,
      onboardingDone: false,
      onboardingStep: 0,
      onboardingPhase: "common" as const,
      profile: {},
      applicationStatus: "draft" as const,
      accountStatus: "restricted" as const,
      tokenVersion: 0,
      createdAt: now,
      updatedAt: now,
    };

    await store.createUser(user);
    await store.ensurePrefs(user.id, { likedCreatorIds: [2] });

    const token = await issueUserToken(user);
    return ok(res, { token, user: publicUser(user) }, 201);
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/login", signInLimit, async (req, res) => {
  try {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(1),
        role: z.enum(["brand", "creator"]).optional(),
      })
      .parse(req.body);
    const user = await store.findUserByEmail(body.email.toLowerCase().trim());
    if (!user || !user.passwordHash) {
      return fail(res, new Error("Invalid email or password"), 401);
    }
    if (!(await verifyPassword(body.password, user.passwordHash))) {
      return fail(res, new Error("Invalid email or password"), 401);
    }
    const token = await issueUserToken(user);
    return ok(res, { token, user: publicUser(user) });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/google", signInLimit, async (req, res) => {
  try {
    const body = z
      .object({
        idToken: z.string().min(20),
        role: z.enum(["brand", "creator"]).optional(),
      })
      .parse(req.body);

    const profile = await verifyGoogleIdToken(body.idToken);
    if (!profile.emailVerified) {
      return fail(res, new Error("Google email is not verified"), 403);
    }

    let user =
      (await store.findUserByGoogleId(profile.sub)) ||
      (await store.findUserByEmail(profile.email));

    const now = new Date().toISOString();
    if (!user) {
      if (!body.role) {
        return ok(res, {
          needsRole: true,
          email: profile.email,
          name: profile.name,
          picture: profile.picture,
        });
      }
      user = {
        id: nanoid(),
        name: profile.name,
        email: profile.email,
        passwordHash: "",
        googleId: profile.sub,
        avatarUrl: profile.picture,
        authProvider: "google",
        role: body.role,
        emailVerified: true,
        onboardingDone: false,
        onboardingStep: 0,
        onboardingPhase: "common",
        profile: {},
        applicationStatus: "draft",
        accountStatus: "restricted",
        tokenVersion: 0,
        createdAt: now,
        updatedAt: now,
      };
      await store.createUser(user);
      await store.ensurePrefs(user.id, {});
    } else {
      user = await store.updateUser(user.id, {
        googleId: profile.sub,
        avatarUrl: profile.picture || user.avatarUrl,
        name: user.name || profile.name,
        emailVerified: true,
        authProvider: user.authProvider === "password" ? "password" : "google",
        ...(body.role && !user.onboardingDone && ["draft", undefined].includes(user.applicationStatus) ? { role: body.role } : {}),
        updatedAt: now,
      });
    }

    if (!user) return fail(res, new Error("Unable to complete Google sign-in"), 500);
    const token = await issueUserToken(user);
    return ok(res, { token, user: publicUser(user) });
  } catch (error) {
    return fail(res, error, 401);
  }
});

authRouter.post("/otp/send", otpSendLimit, async (req, res) => {
  try {
    const body = z
      .object({
        email: z.string().email(),
        purpose: z.enum(["verify", "login"]).default("verify"),
      })
      .parse(req.body);
    const email = body.email.toLowerCase().trim();
    const code = generateOtp();
    const expiresAt = new Date(Date.now() + config.otpTtlMs).toISOString();

    await store.upsertOtp({
      email,
      codeHash: hashOtp(code),
      purpose: body.purpose,
      expiresAt,
      attempts: 0,
    });

    const mail = await sendOtpEmail(email, code, body.purpose);

    return ok(res, {
      ok: true,
      expiresInSec: Math.floor(config.otpTtlMs / 1000),
      message: mail.delivered
        ? `Verification code sent to ${email}`
        : `Verification code generated for ${email}. Configure SMTP to deliver email.`,
      delivered: mail.delivered,
      ...(config.isDev
        ? {
            previewUrl: mail.previewUrl,
            // In local/dev always return code when email transport is unavailable
            ...(!mail.delivered || process.env.OTP_EXPOSE_DEV_CODE === "true"
              ? { devCode: code }
              : {}),
          }
        : {}),
    });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/otp/verify", signInLimit, async (req, res) => {
  try {
    const body = z
      .object({
        email: z.string().email(),
        code: z.string().min(4).max(8),
        /** Sign-up by code: a new email becomes an account of this role. */
        role: z.enum(["brand", "creator"]).optional(),
        name: z.string().trim().min(1).max(80).optional(),
      })
      .parse(req.body);
    const email = body.email.toLowerCase().trim();
    const record = await store.findOtp(email);
    if (!record) return fail(res, new Error("This code has expired or was already used. Tap Resend code for a new one."), 400);
    if (new Date(record.expiresAt).getTime() < Date.now()) {
      return fail(res, new Error("This code has expired. Tap Resend code for a new one."), 400);
    }
    if (record.attempts >= 5) return fail(res, new Error("Too many tries. Tap Resend code for a new one."), 429);

    const valid = hashOtp(body.code.trim()) === record.codeHash;
    if (!valid) {
      await store.incrementOtpAttempts(email);
      return fail(res, new Error("That code isn't right. Check the email we sent and try again."), 400);
    }

    // The code is used up only once sign-in has fully worked, so a failure below can be retried.
    let user = await store.findUserByEmail(email);
    if (user) {
      user = await store.updateUser(user.id, {
        emailVerified: true,
        updatedAt: new Date().toISOString(),
      });
      if (user) await refreshVerificationFlags(user.id).catch((e) => console.warn("[verification] refresh failed", e));
    }

    // New email + a chosen role: create the account right here. The email is proven by the code,
    // there is no password to forget, and the account starts restricted until onboarding and
    // review (face check, social ownership, admin approval) are done.
    let created = false;
    if (!user && body.role) {
      const now = new Date().toISOString();
      const fresh = {
        id: nanoid(),
        // Left for onboarding to fill: a name guessed from the email is often wrong.
        name: body.name || "",
        email,
        passwordHash: await hashPassword(nanoid(32)),
        authProvider: "password" as const,
        role: body.role,
        emailVerified: true,
        onboardingDone: false,
        onboardingStep: 0,
        onboardingPhase: "role" as const,
        profile: {},
        applicationStatus: "draft" as const,
        accountStatus: "restricted" as const,
        tokenVersion: 0,
        createdAt: now,
        updatedAt: now,
      };
      await store.createUser(fresh);
      await store.ensurePrefs(fresh.id, {});
      user = fresh;
      created = true;
    }

    if (!user) {
      await store.deleteOtp(email);
      return ok(res, { verified: true });
    }

    const token = await issueUserToken(user);
    await store.deleteOtp(email);
    return ok(res, { verified: true, created, token, user: publicUser(user) });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.get("/me", requireAuth, (req: AuthedRequest, res) => {
  return ok(res, { user: publicUser(req.user!) });
});

authRouter.post("/demo-login", signInLimit, async (req, res) => {
  try {
    // Public quick-start accounts: development only unless ALLOW_DEMO_LOGIN=true.
    if (!config.allowDemoLogin) return fail(res, new Error("Not found"), 404);
    const body = z.object({ role: z.enum(["brand", "creator"]) }).parse(req.body);
    const email = body.role === "brand" ? "neha@theloom.in" : "aarohi@orbitly.app";
    const name = body.role === "brand" ? "Neha Kapoor" : "Aarohi Mehta";
    let user = await store.findUserByEmail(email);

    if (!user) {
      const now = new Date().toISOString();
      user = {
        id: nanoid(),
        name,
        email,
        passwordHash: await hashPassword("orbitly2025"),
        authProvider: "password",
        role: body.role,
        emailVerified: true,
        onboardingDone: true,
        onboardingStep: 0,
        onboardingPhase: "role",
        profile:
          body.role === "brand"
            ? { company: "The Loom", industry: "Fashion & apparel" }
            : { handle: "@aarohi.edits", city: "Mumbai" },
        createdAt: now,
        updatedAt: now,
      };
      await store.createUser(user);
      await store.ensurePrefs(user.id, { likedCreatorIds: [2] });

      if (body.role === "brand") {
        await store.claimSystemMessages(user.id);
      } else {
        await store.claimSystemWork(user.id);
        await store.claimSystemTransactions(user.id);
      }
    } else {
      user = await store.updateUser(user.id, {
        onboardingDone: true,
        emailVerified: true,
        role: body.role,
        updatedAt: new Date().toISOString(),
      });
    }

    if (!user) return fail(res, new Error("Unable to create demo user"), 500);

    // Demo accounts start approved (dev only, audited). Admin decisions made later are kept.
    if (!user.applicationStatus) {
      user =
        (await store.updateUser(user.id, {
          applicationStatus: "approved",
          accountStatus: "active",
          requirementsMet: true,
        })) ?? user;
      await audit({
        actor: { type: "system", id: "demo-login" },
        action: "application.demo_auto_approve",
        category: "application",
        targetType: "user",
        targetId: user.id,
        after: { applicationStatus: "approved", accountStatus: "active" },
        reason: "Development demo account (ALLOW_DEMO_LOGIN)",
        req,
      });
    }

    // Demo creator Aarohi ↔ catalog creator id 1 so brand bookings reach this account
    if (user.role === "creator" || body.role === "creator") {
      await store.linkCreatorUser(1, user.id);
    }

    const token = await issueUserToken(user);
    return ok(res, { token, user: publicUser(user) });
  } catch (error) {
    return fail(res, error);
  }
});

/** Change the signed-in user's password (needs the current one). */
authRouter.post("/me/password", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(8).max(128),
      })
      .parse(req.body);
    const user = await store.findUserById(req.user!.id);
    if (!user) return fail(res, new Error("User not found"), 404);
    if (!user.passwordHash) {
      return fail(res, new Error("This account signs in with Google, so it has no password to change."), 400);
    }
    if (!(await verifyPassword(body.currentPassword, user.passwordHash))) {
      return fail(res, new Error("Current password is incorrect"), 400);
    }
    if (body.currentPassword === body.newPassword) {
      return fail(res, new Error("Choose a password you haven't used here"), 400);
    }
    await store.updateUser(user.id, {
      passwordHash: await hashPassword(body.newPassword),
      updatedAt: new Date().toISOString(),
    });
    return ok(res, { changed: true });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.patch("/me/location", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        city: z.string().min(1).max(120),
        label: z.string().min(1).max(240).optional(),
        lat: z.number().finite().optional(),
        lon: z.number().finite().optional(),
      })
      .parse(req.body);

    const user = await store.findUserById(req.user!.id);
    if (!user) return fail(res, new Error("User not found"), 404);

    const label = body.label || body.city;
    const fields = {
      ...((user.profile?.fields as Record<string, string>) || {}),
      "Location Details:LOCATION": label,
      "Location Details:CITY": body.city,
      ...(typeof body.lat === "number" ? { "Location Details:LAT": String(body.lat) } : {}),
      ...(typeof body.lon === "number" ? { "Location Details:LON": String(body.lon) } : {}),
    };

    const fresh = await store.updateUser(user.id, {
      profile: {
        ...user.profile,
        fields,
        location: {
          city: body.city,
          label,
          lat: body.lat,
          lon: body.lon,
          updatedAt: new Date().toISOString(),
        },
      },
      city: body.city,
      cityKey: cityKeyOf(body.city),
      updatedAt: new Date().toISOString(),
    });

    if (user.role === "creator") {
      await store.updateCreatorLocation(user.id, {
        city: body.city,
        lat: body.lat,
        lon: body.lon,
      });
    }

    return ok(res, { user: publicUser(fresh || user) });
  } catch (error) {
    return fail(res, error);
  }
});
