import mongoose from "mongoose";
import { config } from "../config.js";
import { logger } from "../utils/logger.js";

function isLocalUri(uri: string) {
  return /localhost|127\.0\.0\.1/.test(uri);
}

export async function connectMongo() {
  const candidates: { uri: string; label: string }[] = [];
  if (config.mongoUri) {
    candidates.push({
      uri: config.mongoUri,
      label: config.mongoUri.includes("mongodb+srv") ? "Atlas" : "primary",
    });
  }
  if (config.mongoFallbackUri) {
    const local = isLocalUri(config.mongoFallbackUri);
    if (local && !config.allowLocalFallback) {
      logger.warn("Skipping local Mongo fallback in production (set ALLOW_LOCAL_MONGO_FALLBACK=true to override)");
    } else {
      candidates.push({
        uri: config.mongoFallbackUri,
        label: local ? "local-fallback" : "fallback",
      });
    }
  }

  if (!candidates.length) {
    throw new Error("MONGODB_URI is missing. Set it in server/.env");
  }

  mongoose.set("strictQuery", true);

  let lastError: unknown;
  for (const { uri, label } of candidates) {
    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
      });
      logger.info("MongoDB connected", {
        label,
        db: mongoose.connection.name,
        readyState: mongoose.connection.readyState,
      });
      return { label, name: mongoose.connection.name };
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      logger.warn("MongoDB connect failed", { label, message: message.slice(0, 240) });
      try {
        await mongoose.disconnect();
      } catch {
        /* ignore */
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Unable to connect to MongoDB");
}

export function mongoReady() {
  return mongoose.connection.readyState === 1;
}

export async function disconnectMongo() {
  await mongoose.disconnect();
}
