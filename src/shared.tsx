import type React from "react";

export type IconName =
  | "home"
  | "search"
  | "briefcase"
  | "message"
  | "user"
  | "bell"
  | "heart"
  | "arrow"
  | "chevron"
  | "pin"
  | "star"
  | "sparkles"
  | "filter"
  | "check"
  | "instagram"
  | "youtube"
  | "facebook"
  | "link"
  | "close"
  | "calendar"
  | "shield"
  | "wallet"
  | "trending"
  | "clock"
  | "camera"
  | "bookmark"
  | "plus"
  | "phone"
  | "send"
  | "lock"
  | "upload"
  | "alert"
  | "refresh"
  | "play"
  | "receipt"
  | "truck"
  | "key";

export const iconPaths: Record<IconName, React.ReactNode> = {
  home: (
    <>
      <path d="m3 11 9-8 9 8" />
      <path d="M5 10v11h14V10M9 21v-7h6v7" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="3" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" />
    </>
  ),
  message: (
    <path d="M21 15a4 4 0 0 1-4 4H8l-5 3 1.5-5A7 7 0 0 1 3 13V8a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v7Z" />
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M14 21h-4" />
    </>
  ),
  heart: (
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
  ),
  arrow: (
    <>
      <path d="M5 12h14M14 7l5 5-5 5" />
    </>
  ),
  chevron: <path d="m9 18 6-6-6-6" />,
  pin: (
    <>
      <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  star: (
    <path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3-5.6-3-5.6 3 1.1-6.3-4.6-4.4 6.3-.9L12 2.8Z" />
  ),
  sparkles: (
    <>
      <path d="m12 3-1.2 3.2a4 4 0 0 1-2.4 2.4L5 10l3.4 1.3a4 4 0 0 1 2.4 2.4L12 17l1.2-3.3a4 4 0 0 1 2.4-2.4L19 10l-3.4-1.4a4 4 0 0 1-2.4-2.4L12 3Z" />
      <path d="m5 17-.5 1.5L3 19l1.5.5L5 21l.5-1.5L7 19l-1.5-.5L5 17Z" />
    </>
  ),
  filter: (
    <>
      <path d="M4 6h16M7 12h10M10 18h4" />
      <circle cx="8" cy="6" r="1" />
      <circle cx="14" cy="12" r="1" />
      <circle cx="12" cy="18" r="1" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r=".5" fill="currentColor" />
    </>
  ),
  youtube: (
    <>
      <path d="M22 12s0-4-1-5-4-1-9-1-8 0-9 1-1 5-1 5 0 4 1 5 4 1 9 1 8 0 9-1 1-5 1-5Z" />
      <path d="m10 9 5 3-5 3V9Z" />
    </>
  ),
  facebook: <path d="M14 8h3V4h-3c-3 0-5 2-5 5v3H6v4h3v6h4v-6h3l1-4h-4V9c0-.6.4-1 1-1Z" />,
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  shield: (
    <>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="5" width="18" height="15" rx="3" />
      <path d="M16 10h6v5h-6a2.5 2.5 0 0 1 0-5Z" />
    </>
  ),
  trending: (
    <>
      <path d="m3 17 6-6 4 4 8-9" />
      <path d="M15 6h6v6" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  camera: (
    <>
      <path d="M14.5 4 16 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3l1.5-3h5Z" />
      <circle cx="12" cy="13" r="3" />
    </>
  ),
  bookmark: <path d="M6 3h12v18l-6-4-6 4V3Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  phone: (
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
  ),
  send: (
    <>
      <path d="m22 2-7 20-4-9-9-4 20-7Z" />
      <path d="M22 2 11 13" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="3" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </>
  ),
  alert: (
    <>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
  refresh: (
    <>
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5M3 21v-5h5" />
    </>
  ),
  play: <path d="M7 4v16l13-8L7 4Z" />,
  receipt: (
    <>
      <path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3Z" />
      <path d="M9 8h6M9 12h6" />
    </>
  ),
  truck: (
    <>
      <path d="M2 6h12v10H2zM14 10h4l4 4v2h-8" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="18" cy="18" r="2" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="m10.8 12.2 9.2-9.2M17 6l3 3M14 9l2 2" />
    </>
  ),
};

export function Icon({
  name,
  size = 20,
  fill = false,
}: {
  name: IconName;
  size?: number;
  fill?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconPaths[name]}
    </svg>
  );
}

export const creators = [
  {
    id: 1,
    name: "Aarohi Mehta",
    handle: "@aarohi.edits",
    city: "Mumbai",
    area: "Bandra West",
    niche: "Fashion · Beauty",
    followers: "248K",
    engagement: "5.8%",
    views: "182K",
    price: "₹28K",
    match: 96,
    image:
      "https://images.unsplash.com/photo-1747264464985-2bc2e20c739e?crop=faces&fit=crop&w=800&h=1040&q=90",
  },
  {
    id: 2,
    name: "Rhea Kapoor",
    handle: "@rheatravels",
    city: "Delhi",
    area: "Hauz Khas",
    niche: "Travel · Lifestyle",
    followers: "186K",
    engagement: "7.2%",
    views: "156K",
    price: "₹22K",
    match: 93,
    image:
      "https://images.unsplash.com/photo-1747205894500-7ca9b76fed0e?crop=faces&fit=crop&w=800&h=1040&q=90",
  },
  {
    id: 3,
    name: "Maya Sharma",
    handle: "@mayamakes",
    city: "Bengaluru",
    area: "Indiranagar",
    niche: "UGC · Wellness",
    followers: "92K",
    engagement: "8.4%",
    views: "104K",
    price: "₹16K",
    match: 91,
    image:
      "https://images.unsplash.com/photo-1582797536372-862bb193b69a?crop=faces&fit=crop&w=800&h=1040&q=90",
  },
  {
    id: 4,
    name: "Kiara Rao",
    handle: "@kiaraonfilm",
    city: "Pune",
    area: "Koregaon Park",
    niche: "Beauty · Video",
    followers: "312K",
    engagement: "4.9%",
    views: "224K",
    price: "₹34K",
    match: 88,
    image:
      "https://images.unsplash.com/photo-1716504628204-47f2df8d2634?crop=faces&fit=crop&w=800&h=1040&q=90",
  },
];

export const campaigns = [
  {
    title: "Monsoon Skin Reset",
    area: "Khar West",
    brand: "Nura Beauty",
    pay: "₹24K",
    type: "2 Reels + Stories",
    color: "#e9d7ff",
    icon: "N",
  },
  {
    title: "Everyday Active",
    brand: "Flex Society",
    pay: "₹18K",
    type: "UGC video",
    color: "#d7f28f",
    icon: "F",
  },
  {
    title: "Mumbai Food Trail",
    area: "Lower Parel",
    brand: "Zesty",
    pay: "₹16K",
    type: "1 Reel + Visit",
    color: "#ffd66b",
    icon: "Z",
  },
];

export type Creator = (typeof creators)[number];
