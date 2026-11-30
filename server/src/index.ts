import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { config } from "./config.js";
import { connectMongo, disconnectMongo, mongoReady } from "./db/mongo.js";
import { buildSeed } from "./db/seed.js";
import { store } from "./db/store.js";
import { rateLimit } from "./middleware/rateLimit.js";
import { attachRealtime } from "./realtime/chat.js";
import { authRouter } from "./routes/auth.js";
import { bookingsRouter } from "./routes/bookings.js";
import { brandsRouter } from "./routes/brands.js";
import { campaignsRouter } from "./routes/campaigns.js";
import { creatorsRouter } from "./routes/creators.js";
import { earningsRouter } from "./routes/earnings.js";
import { messagesRouter } from "./routes/messages.js";
import { notificationsRouter } from "./routes/notifications.js";
import { onboardingRouter } from "./routes/onboarding.js";
import { paymentsRouter, paymentsWebhookRouter } from "./routes/payments.js";
import { placesRouter } from "./routes/places.js";
import { socialRouter } from "./routes/social.js";
import { cartRouter } from "./routes/cart.js";
import { reviewsRouter } from "./routes/reviews.js";
import { logger } from "./utils/logger.js";

const app = express();
app.set("trust proxy", 1);
app.use(cors({ origin: true, credentials: true }));
// Raw body for Razorpay webhook signature verification
app.use(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  (req, _res, next) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = req.body as Buffer;
    if (Buffer.isBuffer(req.body)) {
      try {
        req.body = JSON.parse(req.body.toString("utf8"));
      } catch {
        /* keep buffer; webhook handler re-stringifies */
      }
    }
    next();
  },
  paymentsWebhookRouter,
);
app.use(express.json({ limit: "1mb" }));
app.use(rateLimit({ name: "global", windowMs: 60_000, max: 240 }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "orbitly-api",
    time: new Date().toISOString(),
    env: config.isDev ? "development" : "production",
  });
});

app.get("/api/ready", (_req, res) => {
  const ready = mongoReady();
  res.status(ready ? 200 : 503).json({
    ok: ready,
    db: ready ? "connected" : "disconnected",
    time: new Date().toISOString(),
  });
});

app.use("/api/auth", authRouter);
app.use("/api/onboarding", onboardingRouter);
app.use("/api/brands", brandsRouter);
app.use("/api/creators", creatorsRouter);
app.use("/api/campaigns", campaignsRouter);
app.use("/api/bookings", bookingsRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/cart", cartRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/messages", messagesRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/earnings", earningsRouter);
app.use("/api/places", placesRouter);
app.use("/api/social", socialRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error("Unhandled error", {
    message: err instanceof Error ? err.message : String(err),
  });
  res.status(500).json({ error: "Internal server error" });
});

const httpServer = createServer(app);
let listening = false;

async function start() {
  const mongo = await connectMongo();
  if (config.allowSeedData) {
    const seed = buildSeed();
    const seeded = await store.seedIfEmpty(seed);
    if (seeded) logger.info("MongoDB seeded with demo creators & campaigns");
    const synced = await store.syncCreatorAvailability(seed.creators);
    if (synced) logger.info("Synced creator availability", { count: synced });
  } else {
    logger.info("Seed data disabled (production or ALLOW_SEED_DATA=false)");
  }

  try {
    attachRealtime(httpServer);
    logger.info("Socket.IO realtime attached");
  } catch (err) {
    logger.warn("Socket.IO attach failed — chat falls back to HTTP polling", {
      message: err instanceof Error ? err.message : String(err),
    });
  }

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(config.port, () => {
      listening = true;
      resolve();
    });
  });

  // Periodically expire stale pending bookings (also enforced on list/patch).
  const expiryTimer = setInterval(() => {
    void store.expireStalePendingBookings().then((n) => {
      if (n > 0) logger.info("Expired stale pending bookings", { count: n });
    });
  }, 60_000);
  expiryTimer.unref?.();

  logger.info("Social providers", {
    instagram: Boolean(config.instagram.appId && config.instagram.configId),
    youtubeDataApi: Boolean(process.env.YOUTUBE_API_KEY || process.env.GOOGLE_API_KEY),
  });

  logger.info("Orbitly API listening", {
    port: config.port,
    mongo: mongo.label,
    razorpay: Boolean(config.razorpay.keyId && config.razorpay.keySecret),
    smtp: Boolean(config.smtp.user),
    maps: Boolean(config.googleMapsApiKey),
  });
}

async function shutdown(signal: string) {
  logger.info("Shutting down", { signal });
  await new Promise<void>((resolve) => {
    if (!listening) return resolve();
    httpServer.close(() => resolve());
  });
  await disconnectMongo();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

start().catch((err) => {
  logger.error("Failed to start API", {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
