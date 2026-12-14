import type { Response } from "express";
import { ZodError } from "zod";

export function ok<T>(res: Response, data: T, status = 200) {
  return res.status(status).json(data);
}

/** First problem in a request, said the way a person would: "Enter a valid email address." */
function friendlyZodMessage(error: ZodError) {
  const issue = error.issues[0];
  if (!issue) return "Please check the details and try again.";
  const field = String(issue.path[issue.path.length - 1] ?? "");
  const label = field.replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ").trim().toLowerCase();
  if (field === "email") return "Enter a valid email address.";
  if (field === "code") return "Enter the 6-digit code from the email.";
  if (field === "password") return "Enter your password (at least 8 characters).";
  if (issue.code === "invalid_type" && issue.received === "undefined") return label ? `Please add your ${label}.` : "Something is missing.";
  if (issue.code === "too_small") return label ? `Your ${label} is too short.` : issue.message;
  if (issue.code === "too_big") return label ? `Your ${label} is too long.` : issue.message;
  return label ? `Please check your ${label}.` : issue.message;
}

export function fail(res: Response, error: unknown, status = 400) {
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: friendlyZodMessage(error),
      details: error.flatten(),
    });
  }
  // Database validation means our own data was wrong, never the person's: log it, say something human.
  if (error instanceof Error && (error.name === "ValidationError" || error.name === "CastError")) {
    console.error("[db] validation", error.message);
    return res.status(500).json({ error: "Something went wrong on our side. Please try again." });
  }
  const message = error instanceof Error ? error.message : "Request failed";
  const coded = error as { status?: number; code?: string } | null;
  if (coded && typeof coded.status === "number" && coded.code) return res.status(coded.status).json({ error: message, code: coded.code });
  return res.status(status).json({ error: message });
}

function publicProfile(profile?: Record<string, unknown> | null) {
  if (!profile || typeof profile !== "object") return {};
  const social = profile.social;
  if (!social || typeof social !== "object") return profile;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(social as Record<string, unknown>)) {
    if (value && typeof value === "object") {
      const copy = { ...(value as Record<string, unknown>) };
      delete copy.accessToken;
      delete copy.tokenExpiresAt;
      cleaned[key] = copy;
    } else {
      cleaned[key] = value;
    }
  }
  return { ...profile, social: cleaned };
}

export function publicUser(user: {
  id: string;
  name: string;
  email: string;
  role: string;
  emailVerified: boolean;
  onboardingDone: boolean;
  onboardingStep: number;
  onboardingPhase: string;
  profile: Record<string, unknown>;
  avatarUrl?: string;
  authProvider?: string;
  googleId?: string;
  accountStatus?: string;
  applicationStatus?: string;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerified,
    onboardingDone: user.onboardingDone,
    onboardingStep: user.onboardingStep,
    onboardingPhase: user.onboardingPhase,
    profile: publicProfile(user.profile),
    avatarUrl: user.avatarUrl,
    authProvider: user.authProvider || "password",
    // Accounts from before the review system have no status yet: shown as draft/restricted.
    accountStatus: user.accountStatus || "restricted",
    applicationStatus: user.applicationStatus || "draft",
  };
}
