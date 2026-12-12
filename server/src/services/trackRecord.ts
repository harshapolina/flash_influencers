/** A creator's track record, worked out from real bookings: what brands see on the creator's
 * profile and what the creator sees in "How brands see you". No money figures — those stay private. */
import { BookingModel, CreatorModel, UserModel } from "../db/models.js";

const DONE = ["completed", "delivered"];
const ACTIVE = ["accepted", "in_progress"];

export type TrackRecord = {
  shootsDone: number;
  activeNow: number;
  brandsWorkedWith: number;
  brands: { name: string; image: string; shoots: number }[];
  pastPromotions: { id: string; deliverable: string; brand: string; brandImage: string; date: string }[];
  memberSince: string;
};

type BookingLite = { id: string; status: string; brandUserId?: string; brandName?: string; deliverable?: string; date?: string; completedAt?: string; createdAt?: string };
type UserLite = { id: string; name?: string; avatarUrl?: string; profile?: { company?: string }; createdAt?: string };

export async function trackRecordFor(creatorId: number): Promise<TrackRecord> {
  const creator = (await CreatorModel.findOne({ id: creatorId }, { userId: 1 }).lean()) as { userId?: string } | null;
  const bookings = (await BookingModel.find(
    { creatorId, status: { $in: [...DONE, ...ACTIVE] } },
    { _id: 0, id: 1, status: 1, brandUserId: 1, brandName: 1, deliverable: 1, date: 1, completedAt: 1, createdAt: 1 },
  ).lean()) as unknown as BookingLite[];

  const brandIds = [...new Set(bookings.map((b) => b.brandUserId).filter(Boolean))] as string[];
  const userIds = creator?.userId ? [...brandIds, creator.userId] : brandIds;
  const users = (await UserModel.find({ id: { $in: userIds } }, { _id: 0, id: 1, name: 1, avatarUrl: 1, "profile.company": 1, createdAt: 1 }).lean()) as unknown as UserLite[];
  const byId = new Map(users.map((u) => [u.id, u]));
  const brandOf = (b: BookingLite) => {
    const u = b.brandUserId ? byId.get(b.brandUserId) : undefined;
    return { name: u?.profile?.company || b.brandName || u?.name || "Brand", image: u?.avatarUrl || "" };
  };

  const done = bookings
    .filter((b) => DONE.includes(b.status))
    .sort((a, b) => String(b.completedAt || b.date || b.createdAt).localeCompare(String(a.completedAt || a.date || a.createdAt)));

  const brandMap = new Map<string, { name: string; image: string; shoots: number }>();
  for (const b of done) {
    const brand = brandOf(b);
    const key = b.brandUserId || brand.name;
    const entry = brandMap.get(key) || { ...brand, shoots: 0 };
    entry.shoots += 1;
    brandMap.set(key, entry);
  }

  return {
    shootsDone: done.length,
    activeNow: bookings.filter((b) => ACTIVE.includes(b.status)).length,
    brandsWorkedWith: brandMap.size,
    brands: [...brandMap.values()].sort((a, b) => b.shoots - a.shoots).slice(0, 8),
    pastPromotions: done.slice(0, 6).map((b) => {
      const brand = brandOf(b);
      return { id: b.id, deliverable: b.deliverable || "Promotion", brand: brand.name, brandImage: brand.image, date: b.completedAt || b.date || b.createdAt || "" };
    }),
    memberSince: (creator?.userId && byId.get(creator.userId)?.createdAt) || "",
  };
}
