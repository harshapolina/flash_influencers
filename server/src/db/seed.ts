import { connectMongo, disconnectMongo } from "./mongo.js";
import { store } from "./store.js";
import type { Campaign, CreatorProfile, Message, Transaction, WorkItem } from "./types.js";

const creators: CreatorProfile[] = [
  {
    id: 1,
    name: "Aarohi Mehta",
    handle: "@aarohi.edits",
    city: "Mumbai",
    niche: "Fashion · Beauty",
    followers: "248K",
    followersCount: 248000,
    engagement: "5.8%",
    views: "182K",
    price: "₹28K",
    priceValue: 28000,
    match: 96,
    image:
      "https://images.unsplash.com/photo-1747264464985-2bc2e20c739e?crop=faces&fit=crop&w=800&h=1040&q=90",
    available: true,
    category: "influencer",
    tags: ["Fashion", "Beauty", "UGC"],
    availability: {
      workingDays: [1, 2, 3, 4, 5],
      startTime: "09:00",
      endTime: "18:00",
      leadTime: "1 day",
      sameDay: true,
    },
  },
  {
    id: 2,
    name: "Rhea Kapoor",
    handle: "@rheatravels",
    city: "Delhi",
    niche: "Travel · Lifestyle",
    followers: "186K",
    followersCount: 186000,
    engagement: "7.2%",
    views: "156K",
    price: "₹22K",
    priceValue: 22000,
    match: 93,
    image:
      "https://images.unsplash.com/photo-1747205894500-7ca9b76fed0e?crop=faces&fit=crop&w=800&h=1040&q=90",
    available: true,
    category: "influencer",
    tags: ["Travel", "Lifestyle", "Nearby"],
    availability: {
      workingDays: [1, 2, 3, 4, 5, 6],
      startTime: "10:00",
      endTime: "19:00",
      leadTime: "3 days",
      sameDay: true,
    },
  },
  {
    id: 3,
    name: "Maya Sharma",
    handle: "@mayamakes",
    city: "Bengaluru",
    niche: "UGC · Wellness",
    followers: "92K",
    followersCount: 92000,
    engagement: "8.4%",
    views: "104K",
    price: "₹16K",
    priceValue: 16000,
    match: 91,
    image:
      "https://images.unsplash.com/photo-1582797536372-862bb193b69a?crop=faces&fit=crop&w=800&h=1040&q=90",
    available: true,
    category: "ugc",
    tags: ["UGC", "Wellness", "Fashion"],
    availability: {
      workingDays: [1, 2, 3, 4, 5],
      startTime: "09:00",
      endTime: "17:00",
      leadTime: "3 days",
      sameDay: false,
    },
  },
  {
    id: 4,
    name: "Kiara Rao",
    handle: "@kiaraonfilm",
    city: "Pune",
    niche: "Beauty · Video",
    followers: "312K",
    followersCount: 312000,
    engagement: "4.9%",
    views: "224K",
    price: "₹34K",
    priceValue: 34000,
    match: 88,
    image:
      "https://images.unsplash.com/photo-1716504628204-47f2df8d2634?crop=faces&fit=crop&w=800&h=1040&q=90",
    available: false,
    category: "affiliate",
    tags: ["Beauty", "Video", "Affiliate"],
    availability: {
      workingDays: [2, 3, 4],
      startTime: "11:00",
      endTime: "16:00",
      leadTime: "7 days",
      sameDay: false,
    },
  },
];

const campaigns: Campaign[] = [
  {
    id: "camp-1",
    title: "Monsoon Skin Reset",
    brand: "Nura Beauty",
    pay: "₹24K",
    type: "2 Reels + Stories",
    color: "#e9d7ff",
    icon: "N",
    tags: ["Fashion", "UGC", "Beauty"],
    applyBy: "26 Jun",
    match: 95,
    status: "applications",
    progress: 35,
    creatorsConfirmed: "4 applications pending",
    due: "02 Jul",
    deliverables: "8 deliverables",
    needsAttention: "2 responses expiring soon",
  },
  {
    id: "camp-2",
    title: "Everyday Active",
    brand: "Flex Society",
    pay: "₹18K",
    type: "UGC video",
    color: "#d7f28f",
    icon: "F",
    tags: ["UGC", "Nearby"],
    applyBy: "26 Jun",
    match: 93,
    status: "active",
    progress: 25,
    creatorsConfirmed: "2 of 5 creators confirmed",
    due: "05 Jul",
    deliverables: "6 deliverables",
  },
  {
    id: "camp-3",
    title: "Mumbai Food Trail",
    brand: "Zesty",
    pay: "₹16K",
    type: "1 Reel + Visit",
    color: "#ffd66b",
    icon: "Z",
    tags: ["Nearby", "Lifestyle"],
    applyBy: "28 Jun",
    match: 90,
    status: "applications",
    progress: 10,
    creatorsConfirmed: "Awaiting brand reply",
    due: "05 Jul",
    deliverables: "4 deliverables",
  },
  {
    id: "camp-4",
    title: "Glow From Within",
    brand: "Plum",
    pay: "₹32K",
    type: "1 Reel + 2 Stories",
    color: "#ffd8df",
    icon: "P",
    tags: ["Fashion", "Beauty", "Affiliate"],
    applyBy: "30 Jun",
    match: 89,
    status: "completed",
    progress: 100,
    creatorsConfirmed: "Delivered",
    due: "10 May",
    deliverables: "5 deliverables",
  },
  {
    id: "camp-5",
    title: "Summer Edit 2025",
    brand: "The Loom",
    pay: "₹42K",
    type: "2 Reels + Stories",
    color: "#dfff4f",
    icon: "TL",
    tags: ["Fashion", "Beauty"],
    applyBy: "28 Jun",
    match: 97,
    status: "active",
    progress: 72,
    creatorsConfirmed: "6 of 8 creators confirmed",
    due: "28 Jun",
    deliverables: "12 deliverables",
    needsAttention: "3 submissions to review",
  },
];

const messages: Message[] = [
  {
    id: "msg-1",
    userId: "system",
    peerCreatorId: 1,
    preview: "I’ve uploaded the revised cut for review.",
    campaign: "Summer Edit 2025",
    time: "2m",
    unread: 2,
    category: "campaigns",
  },
  {
    id: "msg-2",
    userId: "system",
    peerCreatorId: 2,
    preview: "Thanks! The 28th works perfectly.",
    campaign: "Monsoon Stories",
    time: "1h",
    unread: 1,
    category: "campaigns",
  },
  {
    id: "msg-3",
    userId: "system",
    peerCreatorId: 3,
    preview: "Your payment has been processed.",
    campaign: "Monsoon Stories",
    time: "Yesterday",
    unread: 0,
    category: "general",
  },
];

const workItems: WorkItem[] = [
  {
    id: "work-1",
    creatorUserId: "system",
    brand: "The Loom",
    title: "Summer Edit 2025",
    status: "Content review",
    progress: 75,
    color: "#dfff4f",
    due: "28 Jun",
    bucket: "active",
    campaignId: "camp-5",
  },
  {
    id: "work-2",
    creatorUserId: "system",
    brand: "Nura Beauty",
    title: "Monsoon Skin Reset",
    status: "Draft in progress",
    progress: 45,
    color: "#c9bcff",
    due: "31 Jun",
    bucket: "active",
    campaignId: "camp-1",
  },
  {
    id: "work-3",
    creatorUserId: "system",
    brand: "Flex Society",
    title: "Everyday Active",
    status: "Product shipped",
    progress: 25,
    color: "#ffcf91",
    due: "03 Jul",
    bucket: "active",
    campaignId: "camp-2",
  },
  {
    id: "work-4",
    creatorUserId: "system",
    brand: "Zesty",
    title: "Mumbai Food Trail",
    status: "Awaiting brand reply",
    progress: 10,
    color: "#ffe08a",
    due: "05 Jul",
    bucket: "applications",
    campaignId: "camp-3",
  },
  {
    id: "work-5",
    creatorUserId: "system",
    brand: "Plum",
    title: "Glow From Within",
    status: "Delivered",
    progress: 100,
    color: "#d7f28f",
    due: "10 May",
    bucket: "completed",
    campaignId: "camp-4",
  },
];

const now = new Date();
const monthsAgo = (n: number) => {
  const d = new Date(now);
  d.setMonth(d.getMonth() - n);
  return d.toISOString();
};

const transactions: Transaction[] = [
  {
    id: "tx-1",
    creatorUserId: "system",
    name: "The Loom",
    desc: "Summer Edit milestone",
    amount: "+₹18,000",
    status: "Paid",
    createdAt: now.toISOString(),
    brand: "The Loom",
    client: "The Loom Apparel",
    business: "Summer Edit 2025",
    campaignId: "camp-5",
  },
  {
    id: "tx-2",
    creatorUserId: "system",
    name: "Nura Beauty",
    desc: "Monsoon campaign",
    amount: "+₹24,000",
    status: "Processing",
    createdAt: now.toISOString(),
    brand: "Nura Beauty",
    client: "Nura Beauty Pvt Ltd",
    business: "Monsoon Skin Reset",
    campaignId: "camp-1",
  },
  {
    id: "tx-3",
    creatorUserId: "system",
    name: "Orbitly",
    desc: "Platform fee",
    amount: "−₹1,920",
    status: "Fee",
    createdAt: now.toISOString(),
    brand: "Orbitly",
    client: "Orbitly",
    business: "Platform fee",
  },
  {
    id: "tx-4",
    creatorUserId: "system",
    name: "Flex Society",
    desc: "Everyday Active payout",
    amount: "+₹12,500",
    status: "Paid",
    createdAt: monthsAgo(1),
    brand: "Flex Society",
    client: "Flex Society Fitness",
    business: "Everyday Active",
    campaignId: "camp-2",
  },
  {
    id: "tx-5",
    creatorUserId: "system",
    name: "Glow Labs",
    desc: "UGC pack",
    amount: "+₹9,800",
    status: "Paid",
    createdAt: monthsAgo(2),
    brand: "Plum",
    client: "Glow Labs / Plum",
    business: "Glow From Within",
    campaignId: "camp-4",
  },
];

/**
 * Only the catalogue creator rows are seeded. Sample campaigns, messages, work and wallet rows are no longer
 * created: everything of that kind the app shows comes from real use.
 */
export function buildSeed() {
  void [campaigns, messages, workItems, transactions];
  return {
    creators,
    campaigns: [] as Campaign[],
    messages: [] as Message[],
    workItems: [] as WorkItem[],
    transactions: [] as Transaction[],
  };
}

const isDirectRun = process.argv[1]?.includes("seed");
if (isDirectRun) {
  const run = async () => {
    await connectMongo();
    await store.replaceSeed(buildSeed());
    console.log(`Seeded ${creators.length} creators, ${campaigns.length} campaigns into MongoDB`);
    await disconnectMongo();
  };
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
