import "dotenv/config";

function splitIds(value?: string) {
  return (value || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

const isProduction = process.env.NODE_ENV === "production";

/** A production server refuses to start with a missing or placeholder secret. */
function secret(name: string, devFallback: string) {
  const value = process.env[name];
  if (value && value.length >= 32 && value !== devFallback) return value;
  if (isProduction) {
    throw new Error(`${name} must be set to a random value of at least 32 characters in production`);
  }
  return value || devFallback;
}

function flag(name: string, fallback: boolean) {
  const value = process.env[name];
  if (value === undefined || value === "") return fallback;
  return value === "true" || value === "1";
}

export const config = {
  port: Number(process.env.PORT || 3001),
  jwtSecret: secret("JWT_SECRET", "orbitly-dev-secret-change-in-prod"),
  /** Separate key for admin tokens, invite tokens and document links. */
  adminSecret: secret("ADMIN_JWT_SECRET", "orbitly-dev-admin-secret-change-in-prod"),
  /** HMAC key that seals each audit record. */
  auditKey: secret("AUDIT_HMAC_KEY", "orbitly-dev-audit-key-change-in-prod"),
  /** base64 of 32 random bytes; required in production for document uploads. */
  documentKey: process.env.DOCUMENT_ENCRYPTION_KEY || "",
  documentDir: process.env.DOCUMENT_STORAGE_DIR || "",
  /** clamd host:port. Without it uploads are marked "not_scanned". */
  clamavHost: process.env.CLAMAV_HOST || "",
  allowUnscannedDocuments: flag("ALLOW_UNSCANNED_DOCUMENTS", !isProduction),
  /** Public demo quick-start logins; never on in production unless explicitly enabled. */
  allowDemoLogin: flag("ALLOW_DEMO_LOGIN", !isProduction),
  /** Seed catalog creators without accounts can appear in scheduled search (dev only). */
  allowSeedCatalog: flag("ALLOW_SEED_CATALOG", !isProduction),
  /** Browser origins allowed to call the API. The Android/iOS app shells are always allowed. */
  corsOrigins: [
    ...splitIds(process.env.CORS_ORIGINS),
    "capacitor://localhost",
    "https://localhost",
    "http://localhost",
  ],
  adminAppUrl: process.env.ADMIN_APP_URL || "http://localhost:5173/admin.html",
  userAppUrl: process.env.USER_APP_URL || "http://localhost:5173/",
  isProduction,
  mongoUri: process.env.MONGODB_URI || "",
  otpTtlMs: 5 * 60 * 1000,
  platformFeeRate: 0.08,
  isDev: !isProduction,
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
