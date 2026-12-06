import { createServer } from "node:http";
import { config } from "./config.js";
import { createApp } from "./app.js";
import { connectMongo } from "./db/mongo.js";
import { buildSeed } from "./db/seed.js";
import { store } from "./db/store.js";
import { attachChatHub } from "./ws/chatHub.js";
import { ensureDefaultRoles } from "./admin/session.js";
import { ensureDefaultRequirements } from "./services/verification.js";
import { runDocumentSweeps } from "./services/documents.js";
import { expireInvitations } from "./services/waitlist.js";
import { sweepBookingTimers } from "./routes/bookings.js";

const app = createApp();

/** Background jobs: invitation expiry and document expiry/retention. */
function startJobs() {
  const run = async () => {
    try {
      const expired = await expireInvitations();
      const docs = await runDocumentSweeps();
      if (expired || docs.expired || docs.purged) console.log(`[jobs] invitations expired ${expired}, documents expired ${docs.expired}, purged ${docs.purged}`);
    } catch (error) {
      console.warn("[jobs] sweep failed", error);
    }
  };
  setTimeout(run, 15_000);
  setInterval(run, 10 * 60_000).unref();
  // Booking timers: shoot auto-confirm (2h), "content due soon" reminders, 72h auto-approve.
  const bookings = () => sweepBookingTimers().catch((error) => console.warn("[jobs] booking sweep failed", error));
  setTimeout(bookings, 20_000);
  setInterval(bookings, 5 * 60_000).unref();
}

async function start() {
  await connectMongo();
  const seed = buildSeed();
  const seeded = await store.seedIfEmpty(seed);
  if (seeded) console.log("MongoDB seeded with demo creators & campaigns");
  const synced = await store.syncCreatorAvailability(seed.creators);
  if (synced) console.log(`Synced availability prefs for ${synced} creators`);
  await ensureDefaultRoles();
  await ensureDefaultRequirements();

  const server = createServer(app);
  attachChatHub(server);
  startJobs();

  server.listen(config.port, () => {
    console.log(`Orbitly API listening on http://localhost:${config.port}`);
    console.log(`Orbitly chat WS on ws://localhost:${config.port}/ws/chat`);
    if (config.smtp.user) console.log(`[mail] SMTP account configured`);
    if (config.allowDemoLogin) console.log("[security] demo login is ENABLED (development)");
  });
}

start().catch((err) => {
  console.error("Failed to start API:", err);
  process.exit(1);
});
