import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import { authRouter } from "./routes/auth.js";
import { accountRouter } from "./routes/account.js";
import { adminRouter } from "./routes/admin/index.js";
import { bookingsRouter } from "./routes/bookings.js";
import { campaignsRouter } from "./routes/campaigns.js";
import { creatorsRouter } from "./routes/creators.js";
import { earningsRouter } from "./routes/earnings.js";
import { messagesRouter } from "./routes/messages.js";
import { notificationsRouter } from "./routes/notifications.js";
import { onboardingRouter } from "./routes/onboarding.js";
import { placesRouter } from "./routes/places.js";
import { socialRouter } from "./routes/social.js";
import { referencesRouter } from "./routes/references.js";
import { apiCsp, corsOrigin, rateLimit, requestId, securityHeaders } from "./middleware/security.js";

/** The HTTP app, without listening or connecting (so tests can mount it). */
export function createApp() {
  const app = express();
  app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);
  app.disable("x-powered-by");
  app.use(requestId);
  app.use(securityHeaders);
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({
      ok: dbUp,
      service: "orbitly-api",
      db: dbUp ? "connected" : "disconnected",
      ws: "/ws/chat",
      time: new Date().toISOString(),
    });
  });

  // Brute-force protection on user sign-in and OTP endpoints.
  app.use(["/api/auth/login", "/api/auth/otp/verify", "/api/auth/otp/send", "/api/auth/register"], rateLimit({ name: "user-auth", windowMs: 15 * 60_000, max: 50 }));

  app.use("/api/auth", authRouter);
  app.use("/api/onboarding", onboardingRouter);
  app.use("/api/account", apiCsp, accountRouter);
  app.use("/api/admin", apiCsp, adminRouter);
  app.use("/api/creators", creatorsRouter);
  app.use("/api/campaigns", campaignsRouter);
  app.use("/api/bookings", bookingsRouter);
  app.use("/api/references", referencesRouter);
  app.use("/api/messages", messagesRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/earnings", earningsRouter);
  app.use("/api/places", placesRouter);
  app.use("/api/social", socialRouter);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = (err as { status?: number; type?: string }).status;
    if (status === 413) return res.status(413).json({ error: "Request too large" });
    if (status === 400 && (err as { type?: string }).type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  });
  return app;
}
