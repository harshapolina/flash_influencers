/**
 * Records that a user was active. "Active users" on the admin dashboard counts distinct
 * users with at least one authenticated request on a day (IST), from these records.
 */
import { UserModel } from "../db/models.js";
import { UserActivityModel } from "../admin/models.js";

const lastWrite = new Map<string, number>();
const THROTTLE_MS = 5 * 60 * 1000;

export function istDay(date = new Date()) {
  return new Date(date.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Fire-and-forget; at most one write per user every five minutes per process. */
export function trackActivity(user: { id: string; role: string }) {
  const now = Date.now();
  const last = lastWrite.get(user.id) || 0;
  if (now - last < THROTTLE_MS) return;
  lastWrite.set(user.id, now);
  if (lastWrite.size > 50_000) lastWrite.clear();
  const at = new Date(now).toISOString();
  void Promise.all([
    UserModel.updateOne({ id: user.id }, { $set: { lastActiveAt: at } }),
    UserActivityModel.updateOne(
      { userId: user.id, day: istDay(new Date(now)) },
      { $set: { lastAt: at, role: user.role }, $setOnInsert: { firstAt: at } },
      { upsert: true },
    ),
  ]).catch((error) => console.warn("activity tracking failed", error));
}
