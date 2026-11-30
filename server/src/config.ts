import "dotenv/config";

function splitIds(value?: string) {
  return (value || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

const isDev = process.env.NODE_ENV !== "production";
const jwtSecret = process.env.JWT_SECRET || "";

if (!isDev && (!jwtSecret || jwtSecret === "orbitly-dev-secret-change-in-prod")) {
  throw new Error("JWT_SECRET must be set to a strong value in production");
}

if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI is required");
}

/** In production, never fall back to local Mongo unless explicitly allowed. */
const allowLocalFallback =
  isDev || process.env.ALLOW_LOCAL_MONGO_FALLBACK === "true";

export const config = {
  port: Number(process.env.PORT || 3001),
  jwtSecret: jwtSecret || "orbitly-dev-secret-change-in-prod",
  mongoUri: process.env.MONGODB_URI || "",
  mongoFallbackUri: process.env.MONGODB_FALLBACK_URI || "",
  allowLocalFallback,
  otpTtlMs: 5 * 60 * 1000,
  otpMaxAttempts: 5,
  startOtpMaxAttempts: 5,
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || "2h",
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30),
  platformFeeRate: Number(process.env.PLATFORM_FEE_RATE || 0.08),
  isDev,
  allowDemoLogin: isDev && process.env.ALLOW_DEMO_LOGIN !== "false",
  allowSeedData: isDev && process.env.ALLOW_SEED_DATA !== "false",
  requirePaymentToComplete: process.env.REQUIRE_PAYMENT_TO_COMPLETE !== "false",
  googleClientIds: splitIds(
    process.env.GOOGLE_CLIENT_IDS || process.env.GOOGLE_CLIENT_ID || "",
  ),
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || "",
  },
  instagram: {
    appId: process.env.INSTAGRAM_APP_ID || process.env.META_APP_ID || "",
    appSecret: process.env.INSTAGRAM_APP_SECRET || process.env.META_APP_SECRET || "",
    configId: process.env.INSTAGRAM_CONFIG_ID || "",
    redirectUri:
      process.env.INSTAGRAM_REDIRECT_URI ||
      `http://localhost:${Number(process.env.PORT || 3001)}/api/social/instagram/callback`,
  },
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || "",
  geoapifyApiKey: process.env.GEOAPIFY_API_KEY || "",
  locationIqApiKey: process.env.LOCATIONIQ_API_KEY || "",
  fcm: {
    serverKey: process.env.FCM_SERVER_KEY || "",
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || "",
    keySecret: process.env.RAZORPAY_KEY_SECRET || "",
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
  },
};
