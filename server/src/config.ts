import "dotenv/config";

function splitIds(value?: string) {
  return (value || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

const isProd = process.env.NODE_ENV === "production";
const DEV_JWT_SECRET = "orbitly-dev-secret-change-in-prod";
if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEV_JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error("JWT_SECRET must be set to a random value of at least 32 characters in production");
}

export const config = {
  port: Number(process.env.PORT || 3001),
  jwtSecret: process.env.JWT_SECRET || DEV_JWT_SECRET,
  /** Browser origins allowed to call the API. The Android/iOS app shells are always allowed. */
  corsOrigins: [
    ...splitIds(process.env.CORS_ORIGINS),
    "capacitor://localhost",
    "https://localhost",
    "http://localhost",
  ],
  allowDemoLogin: !isProd || process.env.ALLOW_DEMO_LOGIN === "true",
  mongoUri: process.env.MONGODB_URI || "",
  otpTtlMs: 5 * 60 * 1000,
  platformFeeRate: 0.08,
  isDev: !isProd,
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
};
