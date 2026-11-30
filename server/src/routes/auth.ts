import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { config } from "../config.js";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { verifyGoogleIdToken } from "../services/googleAuth.js";
import { sendOtpEmail } from "../services/mail.js";
import { fail, ok, publicUser } from "../utils/http.js";
import { rateLimit } from "../middleware/rateLimit.js";
import {
  generateOtp,
  generateRefreshToken,
  hashOtp,
  hashPassword,
  hashToken,
  signToken,
  verifyPassword,
} from "../utils/crypto.js";
import type { User } from "../db/types.js";

export const authRouter = Router();

async function issueSession(user: User) {
  const token = await signToken({ sub: user.id, role: user.role, email: user.email });
  const refreshToken = generateRefreshToken();
  const expiresAt = new Date(
    Date.now() + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  ).toISOString();
  await store.createRefreshToken({
    id: nanoid(),
    userId: user.id,
    tokenHash: hashToken(refreshToken),
    expiresAt,
    createdAt: new Date().toISOString(),
  });
  return { token, refreshToken, expiresAt };
}

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["brand", "creator"]),
});

authRouter.post("/register", async (req, res) => {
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
      createdAt: now,
      updatedAt: now,
    };

    await store.createUser(user);
    await store.ensurePrefs(user.id, {});

    const session = await issueSession(user);
    return ok(res, { ...session, user: publicUser(user) }, 201);
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/login", async (req, res) => {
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
    const session = await issueSession(user);
    return ok(res, { ...session, user: publicUser(user) });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/google", async (req, res) => {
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
        ...(body.role && !user.onboardingDone ? { role: body.role } : {}),
        updatedAt: now,
      });
    }

    if (!user) return fail(res, new Error("Unable to complete Google sign-in"), 500);
    const session = await issueSession(user);
    return ok(res, { ...session, user: publicUser(user) });
  } catch (error) {
    return fail(res, error, 401);
  }
});

authRouter.post(
  "/otp/send",
  rateLimit({ name: "otp-send", windowMs: 15 * 60_000, max: 8, key: (req) => String(req.body?.email || req.ip) }),
  async (req, res) => {
  try {
    const body = z
      .object({
        email: z.string().email(),
        purpose: z.enum(["verify", "login", "reset"]).default("verify"),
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

authRouter.post("/otp/verify", async (req, res) => {
  try {
    const body = z
      .object({
        email: z.string().email(),
        code: z.string().min(4).max(8),
      })
      .parse(req.body);
    const email = body.email.toLowerCase().trim();
    const record = await store.findOtp(email);
    if (!record) return fail(res, new Error("No OTP requested for this email"), 400);
    if (new Date(record.expiresAt).getTime() < Date.now()) {
      return fail(res, new Error("OTP expired. Request a new code."), 400);
    }
    if (record.attempts >= config.otpMaxAttempts) {
      return fail(res, new Error("Too many attempts. Request a new code."), 429);
    }

    const valid = hashOtp(body.code.trim()) === record.codeHash;
    if (!valid) {
      await store.incrementOtpAttempts(email);
      return fail(res, new Error("Invalid verification code"), 400);
    }

    await store.deleteOtp(email);
    let user = await store.findUserByEmail(email);
    if (user) {
      user = await store.updateUser(user.id, {
        emailVerified: true,
        updatedAt: new Date().toISOString(),
      });
    }

    if (!user) return ok(res, { verified: true });

    const session = await issueSession(user);
    return ok(res, { verified: true, ...session, user: publicUser(user) });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/refresh", async (req, res) => {
  try {
    const body = z.object({ refreshToken: z.string().min(20) }).parse(req.body);
    const record = await store.consumeRefreshToken(hashToken(body.refreshToken));
    if (!record) return fail(res, new Error("Invalid or already-used refresh token"), 401);
    const user = await store.findUserById(record.userId);
    if (!user) return fail(res, new Error("User not found"), 401);
    const session = await issueSession(user);
    return ok(res, { ...session, user: publicUser(user) });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/logout", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const body = z.object({ refreshToken: z.string().optional() }).parse(req.body || {});
    if (body.refreshToken) await store.revokeRefreshToken(hashToken(body.refreshToken));
    else await store.revokeAllRefreshTokens(req.user!.id);
    return ok(res, { ok: true });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/forgot-password", rateLimit({ name: "forgot", windowMs: 15 * 60_000, max: 5 }), async (req, res) => {
  try {
    const body = z.object({ email: z.string().email() }).parse(req.body);
    const email = body.email.toLowerCase().trim();
    const user = await store.findUserByEmail(email);
    // Always return ok to avoid email enumeration.
    if (user?.passwordHash) {
      const code = generateOtp();
      await store.upsertOtp({
        email,
        codeHash: hashOtp(code),
        purpose: "reset",
        expiresAt: new Date(Date.now() + config.otpTtlMs).toISOString(),
        attempts: 0,
      });
      await sendOtpEmail(email, code, "reset");
    }
    return ok(res, {
      ok: true,
      message: "If that email exists, a reset code was sent.",
    });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.post("/reset-password", async (req, res) => {
  try {
    const body = z
      .object({
        email: z.string().email(),
        code: z.string().min(4).max(8),
        password: z.string().min(6),
      })
      .parse(req.body);
    const email = body.email.toLowerCase().trim();
    const record = await store.findOtp(email);
    if (!record || record.purpose !== "reset") {
      return fail(res, new Error("No reset code requested"), 400);
    }
    if (new Date(record.expiresAt).getTime() < Date.now()) {
      return fail(res, new Error("Reset code expired"), 400);
    }
    if (record.attempts >= config.otpMaxAttempts) {
      return fail(res, new Error("Too many attempts"), 429);
    }
    if (hashOtp(body.code.trim()) !== record.codeHash) {
      await store.incrementOtpAttempts(email);
      return fail(res, new Error("Invalid reset code"), 400);
    }
    const user = await store.findUserByEmail(email);
    if (!user) return fail(res, new Error("User not found"), 404);
    await store.updateUser(user.id, {
      passwordHash: await hashPassword(body.password),
      updatedAt: new Date().toISOString(),
    });
    await store.deleteOtp(email);
    await store.revokeAllRefreshTokens(user.id);
    return ok(res, { ok: true, message: "Password updated. Please sign in." });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.delete("/me", requireAuth, async (req: AuthedRequest, res) => {
  try {
    await store.revokeAllRefreshTokens(req.user!.id);
    await store.deleteUser(req.user!.id);
    return ok(res, { ok: true, deleted: true });
  } catch (error) {
    return fail(res, error);
  }
});

authRouter.get("/me", requireAuth, (req: AuthedRequest, res) => {
  return ok(res, { user: publicUser(req.user!) });
});

authRouter.post("/demo-login", async (req, res) => {
  try {
    if (!config.allowDemoLogin) {
      return fail(res, new Error("Demo login is disabled"), 403);
    }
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

    // Demo creator Aarohi ↔ catalog creator id 1 so brand bookings reach this account
    if (user.role === "creator" || body.role === "creator") {
      await store.linkCreatorUser(1, user.id);
    }

    const session = await issueSession(user);
    return ok(res, { ...session, user: publicUser(user) });
  } catch (error) {
    return fail(res, error);
  }
});
