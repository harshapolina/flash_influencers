import { Capacitor } from "@capacitor/core";

function resolveApiBase() {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  if (Capacitor.isNativePlatform()) {
    // Android emulator → host machine loopback
    if (Capacitor.getPlatform() === "android") return "http://10.0.2.2:3001/api";
    // iOS simulator / USB with adb reverse: localhost works
    return "http://localhost:3001/api";
  }
  return "/api";
}

const API_BASE = resolveApiBase();
/** Native: try configured base, then localhost (adb reverse) as backup. */
const API_BASES = Capacitor.isNativePlatform()
  ? Array.from(new Set([API_BASE, "http://localhost:3001/api"].filter(Boolean)))
  : [API_BASE];
const TOKEN_KEY = "orbitly.token";
const TOKEN_SAVED_AT_KEY = "orbitly.token.savedAt";
/** Client-side max age (40 days). Server JWT is 35d. */
const TOKEN_MAX_AGE_MS = 40 * 24 * 60 * 60 * 1000;

export type ApiUser = {
  id: string;
  name: string;
  email: string;
  role: "brand" | "creator";
  emailVerified: boolean;
  onboardingDone: boolean;
  onboardingStep: number;
  onboardingPhase: "common" | "role";
  profile: Record<string, unknown>;
  avatarUrl?: string;
  authProvider?: string;
};

export function getToken() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return null;
  const savedAt = Number(localStorage.getItem(TOKEN_SAVED_AT_KEY) || "0");
  if (savedAt && Date.now() - savedAt > TOKEN_MAX_AGE_MS) {
    setToken(null);
    return null;
  }
  return token;
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TOKEN_SAVED_AT_KEY, String(Date.now()));
  } else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_SAVED_AT_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let res: Response | null = null;
  for (const base of API_BASES) {
    try {
      res = await fetch(`${base}${path}`, { ...options, headers });
      break;
    } catch {
      /* try next base */
    }
  }
  if (!res) {
    throw new Error(
      "Cannot reach Orbitly API. Start the server (`npm --prefix server run dev`) and keep Wi‑Fi on the same network (or USB with adb reverse).",
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const api = {
  health: () => request<{ ok: boolean }>("/health"),
  register: (body: { name: string; email: string; password: string; role: "brand" | "creator" }) =>
    request<{ token: string; user: ApiUser }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string; role?: "brand" | "creator" }) =>
    request<{ token: string; user: ApiUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  googleLogin: (body: { idToken: string; role?: "brand" | "creator" }) =>
    request<{ token?: string; user?: ApiUser; needsRole?: boolean; email?: string; name?: string }>(
      "/auth/google",
      { method: "POST", body: JSON.stringify(body) },
    ),
  demoLogin: (role: "brand" | "creator") =>
    request<{ token: string; user: ApiUser }>("/auth/demo-login", {
      method: "POST",
      body: JSON.stringify({ role }),
    }),
  sendOtp: (email: string, purpose: "verify" | "login" = "verify") =>
    request<{
      ok: boolean;
      expiresInSec: number;
      message: string;
      delivered?: boolean;
      previewUrl?: string;
      devCode?: string;
    }>("/auth/otp/send", {
      method: "POST",
      body: JSON.stringify({ email, purpose }),
    }),
  verifyOtp: (email: string, code: string) =>
    request<{ verified: boolean; token?: string; user?: ApiUser }>("/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    }),
  me: () => request<{ user: ApiUser }>("/auth/me"),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<{ changed: boolean }>("/auth/me/password", { method: "POST", body: JSON.stringify(body) }),
  saveOnboardingProgress: (body: Record<string, unknown>) =>
    request<{ user: ApiUser }>("/onboarding/progress", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  completeOnboarding: (body?: { role?: "brand" | "creator"; profile?: Record<string, unknown> }) =>
    request<{ user: ApiUser }>("/onboarding/complete", {
      method: "POST",
      body: JSON.stringify(body || {}),
    }),
  matchCreators: (params: MatchParams) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v === undefined || v === null || v === "") return;
      qs.set(k, Array.isArray(v) ? v.join(",") : String(v));
    });
    return request<MatchResult>(`/creators/match?${qs.toString()}`);
  },
  listCreators: (params: Record<string, string | number | boolean>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => qs.set(k, String(v)));
    return request<{
      creators: import("../types").Creator[];
      total: number;
      likedIds: number[];
      savedIds: number[];
    }>(`/creators?${qs.toString()}`);
  },
  likeCreator: (id: number) =>
    request<{ likedIds: number[]; liked: boolean }>(`/creators/${id}/like`, { method: "POST" }),
  saveCreator: (id: number) =>
    request<{ savedIds: number[]; saved: boolean }>(`/creators/${id}/save`, { method: "POST" }),
  myCreatorProfile: () =>
    request<{ creator: import("../types").Creator }>("/creators/me"),
  updateMyAvailability: (body: {
    available?: boolean;
    sameDay?: boolean;
    leadTime?: string;
    workingDays?: number[];
    startTime?: string;
    endTime?: string;
    dayOverrides?: Record<string, "available" | "unavailable">;
    toggleDate?: { date: string; status?: "available" | "unavailable" };
    addPersonalBlock?: { date: string; title: string; time?: string };
    removePersonalBlockId?: string;
    googleCalendarAction?: "connect" | "disconnect" | "sync";
  }) =>
    request<{ creator: import("../types").Creator }>("/creators/me/availability", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  myAvailabilityCalendar: (month?: string) => {
    const qs = month ? `?month=${encodeURIComponent(month)}` : "";
    return request<{
      creator: import("../types").Creator;
      month: string;
      days: Array<{
        date: string;
        status: "open" | "closed" | "booked" | "google" | "personal";
        label: string;
        bookings: Array<{ id: string; title: string; time?: string; brand?: string }>;
        personal: Array<{ id: string; title: string; time?: string }>;
      }>;
      summary: {
        openDays: number;
        busyDays: number;
        closedDays: number;
        googleConnected: boolean;
      };
    }>(`/creators/me/availability-calendar${qs}`);
  },
  listCampaigns: (params: Record<string, string | number | boolean> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => qs.set(k, String(v)));
    return request<{
      campaigns: import("../types").Campaign[];
      savedCampaignIds?: string[];
      appliedCampaignIds?: string[];
      bookings?: import("../types").Booking[];
      counts?: Record<string, number>;
    }>(`/campaigns?${qs.toString()}`);
  },
  createCampaign: (body: {
    title: string;
    type?: string;
    pay?: string;
    deliverables?: string;
    tags?: string[];
    due?: string;
    applyBy?: string;
  }) =>
    request<{ campaign: import("../types").BrandCampaign }>("/campaigns", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  saveCampaign: (id: string) =>
    request<{ savedCampaignIds: string[]; saved: boolean }>(`/campaigns/${id}/save`, {
      method: "POST",
    }),
  applyCampaign: (id: string) =>
    request<{
      applied: boolean;
      accepted?: boolean;
      appliedCampaignIds: string[];
      threadId?: string;
    }>(`/campaigns/${id}/apply`, {
      method: "POST",
    }),
  myWork: (bucket?: string) =>
    request<{ items: import("../types").WorkItem[]; counts: Record<string, number> }>(
      `/campaigns/work/mine${bucket ? `?bucket=${bucket}` : ""}`,
    ),
  acceptWork: (id: string) =>
    request<{ item: import("../types").WorkItem }>(`/campaigns/work/${id}/accept`, {
      method: "POST",
    }),
  createBooking: (body: {
    creatorId: number;
    creatorIds?: number[];
    deliverable: string;
    price?: number;
    date: string;
    time?: string;
    location: string;
    mode?: "instant" | "schedule";
    bookingType?: import("../types").BookingType;
    brief?: string;
    multiplier?: number;
    offerAmount?: number;
    geo?: { lat: number; lon: number };
    paymentMethod?: "upi" | "card" | "netbanking";
  }) =>
    request<{ booking: import("../types").Booking; bookings?: import("../types").Booking[]; skipped?: string[] }>("/bookings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listBookings: () => request<{ bookings: import("../types").Booking[] }>("/bookings"),
  getBooking: (id: string) => request<{ booking: import("../types").Booking }>(`/bookings/${id}`),
  bookingQuote: (creatorId: number, amount?: number) =>
    request<{ quote: import("../types").BookingQuote }>(
      `/bookings/quote/${creatorId}${amount ? `?amount=${Math.round(amount)}` : ""}`,
    ),
  bookingAction: (
    id: string,
    action:
      | "offer"
      | "offer/accept"
      | "offer/withdraw"
      | "journey/start"
      | "journey/ping"
      | "balance-mode"
      | "check-in" | "deliver" | "revision" | "approve" | "rate" | "cancel" | "dispute" | "resolve"
      | "close-request" | "close-respond",
    body: Record<string, unknown> = {},
  ) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/${action}`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  cancelPreview: (id: string) =>
    request<{ outcome: { refund: number; toCreator: number; rule: string } }>(`/bookings/${id}/cancel-preview`),
  updateBookingStatus: (id: string, status: "accepted" | "rejected" | "completed") =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  acceptBooking: (id: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "accepted" }),
    }),
  openBookingChat: (id: string) =>
    request<{ threadId: string; booking: import("../types").Booking }>(
      `/bookings/${id}/open-chat`,
      { method: "POST" },
    ),
  declineBooking: (id: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "rejected" }),
    }),
  /** Type the shoot code the other side read out (start or end, whichever is live). */
  enterShootCode: (id: string, code: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/handshake`, {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  refreshShootCode: (id: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/handshake/refresh`, { method: "POST" }),
  listMessages: (tab = "all") =>
    request<{ messages: import("../types").InboxMessage[]; unreadCount: number }>(
      `/messages?tab=${tab}`,
    ),
  listChatThread: (creatorId: number) =>
    request<{
      lines: { id: string; text: string; createdAt: string; mine: boolean }[];
    }>(`/messages/thread/${creatorId}`),
  sendChatMessage: (creatorId: number, text: string) =>
    request<{ line: { id: string; text: string; createdAt: string; mine: boolean } }>(
      `/messages/thread/${creatorId}`,
      { method: "POST", body: JSON.stringify({ text }) },
    ),
  markMessageRead: (id: string) =>
    request<{ ok: boolean }>(`/messages/${id}/read`, { method: "POST" }),
  getThread: (threadId: string) =>
    request<{
      threadId: string;
      bookingId?: string;
      campaign: string;
      peer: { id?: string; name: string; image: string };
      messages: import("../types").ChatLine[];
    }>(`/messages/thread/${threadId}`),
  openThread: (body: { threadId?: string; peerCreatorId?: number; campaign?: string }) =>
    request<{
      threadId: string;
      bookingId?: string;
      campaign: string;
      peer: { id?: string; name: string; image: string };
      messages: import("../types").ChatLine[];
    }>("/messages/open", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  sendThreadMessage: (threadId: string, text: string) =>
    request<{ message: import("../types").ChatLine }>(`/messages/thread/${threadId}/send`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  earnings: () => request<any>("/earnings"),
  settleDues: (paymentMethod: "upi" | "card" | "netbanking") =>
    request<{ ok: boolean; cleared: number }>("/earnings/settle", { method: "POST", body: JSON.stringify({ paymentMethod }) }),
  withdraw: () => request<{ ok: boolean; available: number }>("/earnings/withdraw", { method: "POST" }),
  searchPlaces: (q: string) =>
    request<{ places: PlaceResult[] }>(`/places?q=${encodeURIComponent(q)}`),
  reversePlace: (lat: number, lon: number) =>
    request<{ place: PlaceResult }>(`/places/reverse?lat=${lat}&lon=${lon}`),
  ipPlace: () => request<{ place: PlaceResult & { source?: string; ip?: string } }>("/places/ip"),
  updateMyLocation: (body: { city: string; label?: string; lat?: number; lon?: number }) =>
    request<{ user: ApiUser }>("/auth/me/location", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  instagramAuthUrl: () => request<{ url: string }>("/social/instagram/start"),
  connectSocial: (body: { platform: "instagram" | "youtube"; handle: string }) =>
    request<{ account: SocialAccount; user: ApiUser }>("/social/connect", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  refreshSocial: (platform: "instagram" | "youtube") =>
    request<{ account: SocialAccount; user: ApiUser }>(`/social/${platform}/refresh`, { method: "POST" }),
  disconnectSocial: (platform: "instagram" | "youtube") =>
    request<{ user: ApiUser }>(`/social/${platform}`, { method: "DELETE" }),
};

export type PlaceResult = {
  id: number;
  label: string;
  city: string;
  region: string;
  country: string;
  lat: number;
  lon: number;
};

export type SocialAccount = {
  platform: "instagram" | "youtube";
  handle: string;
  name: string;
  avatar?: string;
  url: string;
  followers?: number;
  following?: number;
  posts?: number;
  views?: number;
  viewRate?: number;
  topPosts: { title: string; url: string; thumbnail?: string; views?: number }[];
  connectedAt: string;
  syncedAt?: string;
};

export type MatchParams = {
  mode: "instant" | "schedule";
  date?: string;
  radiusKm: number;
  budget: number;
  count: number;
  lat?: number;
  lon?: number;
  niches?: string[];
  platforms?: string[];
};

export type MatchedCreator = import("../types").Creator & {
  distanceKm: number | null;
  lat?: number;
  lon?: number;
  replyMinutes: number | null;
  reliability: number | null;
  verified: boolean;
  matchReasons: string[];
  platforms: string[];
};

export type MatchResult = {
  center: { lat: number; lon: number; label: string } | null;
  radiusKm: number;
  /** Instant only: true when nobody was in-radius so nearest Instant creators were returned. */
  radiusExpanded?: boolean;
  creators: MatchedCreator[];
  total: number;
  availableTotal: number;
  verified: number;
  topMatch: number | null;
  avgReplyMinutes: number | null;
  nearestOutsideKm: number | null;
};
