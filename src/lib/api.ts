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
/** Base URL for native HTTP calls made outside `request` (e.g. background location). */
export const apiBaseUrl = () => API_BASE;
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
  /** Marketplace access; missing means restricted (deny by default). */
  accountStatus?: "restricted" | "active" | "suspended" | "blocked" | "deactivated" | "deletion_pending" | "deleted";
  applicationStatus?: "draft" | "submitted" | "pending_review" | "under_review" | "info_required" | "waitlisted" | "approved" | "rejected" | "withdrawn";
};

/** Worked out on the server from real bookings (no money figures). */
export type TrackRecord = {
  shootsDone: number;
  activeNow: number;
  brandsWorkedWith: number;
  brands: { name: string; image: string; shoots: number }[];
  pastPromotions: { id: string; deliverable: string; brand: string; brandImage: string; date: string }[];
  memberSince: string;
};

export type AccountRequirement = { key: string; label: string; description?: string; kind: string; documentType?: string; mandatory: boolean; satisfied: boolean; state: string; detail?: string };
export type AccountDocument = { id: string; type: string; label: string; version: number; status: string; scanStatus: string; uploadedAt: string; expiresAt?: string; rejectionReason?: string };
export type AccountStatusInfo = {
  accountStatus: NonNullable<ApiUser["accountStatus"]>;
  applicationStatus: NonNullable<ApiUser["applicationStatus"]>;
  capabilities: string[];
  message: string | null;
  application: {
    status: string;
    submittedAt?: string;
    decidedAt?: string;
    reason: string | null;
    infoRequests: { id: string; message: string; items: string[]; requestedAt: string }[];
    canReapply: boolean;
    reapplyAfter: string | null;
  };
  requirements: AccountRequirement[];
  documents: AccountDocument[];
  documentTypes: Record<string, string>;
  waitlist: { status: string; reason: string | null; enteredAt: string; queue: { position: number; total: number } | null; invitation: { expiresAt: string; sentAt: string } | null } | null;
};
export type SupportTicketSummary = { id: string; subject: string; status: string; messages: { fromType: string; text: string; at: string }[]; createdAt: string; updatedAt: string };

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

export const ACCOUNT_ACCESS_EVENT = "orbitly:account-access";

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
    if (res.status === 403 && (data.code === "ACCOUNT_RESTRICTED" || data.code === "ACCOUNT_BLOCKED")) {
      // Access changed server-side (review decision, suspension…): let the app re-check.
      window.dispatchEvent(new CustomEvent(ACCOUNT_ACCESS_EVENT, { detail: data.code }));
    }
    throw err;
  }
  return data as T;
}

/** Loads a private reference file with the signed-in user's token and returns a local object URL. */
export async function referenceObjectUrl(fileId: string) {
  const token = getToken();
  for (const base of API_BASES) {
    try {
      const res = await fetch(`${base}/references/${encodeURIComponent(fileId)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error(res.status === 404 ? "File not found" : `Could not load file (${res.status})`);
      return URL.createObjectURL(await res.blob());
    } catch (error) {
      if (base === API_BASES[API_BASES.length - 1]) throw error;
    }
  }
  throw new Error("Could not load file");
}

/** The other person in a chat. Brands come with a short public card; never a phone or email. */
export type BrandCard = {
  kind: "brand";
  company: string;
  industry?: string;
  city?: string;
  memberSince: string;
  verified: boolean;
  bookingsWithYou: number;
  completedWithYou: number;
  totalBookings: number;
  completedTotal: number;
};
export type ChatPeer = { id?: string; name: string; image: string; creatorId?: number; profile?: BrandCard };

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
  verifyOtp: (email: string, code: string, signUp?: { role: "brand" | "creator"; name?: string }) =>
    request<{ verified: boolean; created?: boolean; token?: string; user?: ApiUser }>("/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ email, code, ...(signUp || {}) }),
    }),
  me: () => request<{ user: ApiUser }>("/auth/me"),
  accountStatus: () => request<AccountStatusInfo>("/account/status"),
  uploadDocument: (type: string, file: File) =>
    request<{ document: AccountDocument }>(`/account/documents?type=${encodeURIComponent(type)}`, {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    }),
  /** Public profile photo (the picture brands see on your card). Raw image body. */
  uploadAvatar: (file: File) =>
    request<{ avatarUrl: string; verification: "submitted" | "skipped" }>("/account/avatar", {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    }),
  uploadCover: (file: File) =>
    request<{ coverImages: string[] }>("/account/cover", {
      method: "POST",
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file,
    }),
  removeCover: (url: string) => request<{ coverImages: string[] }>(`/account/cover?url=${encodeURIComponent(url)}`, { method: "DELETE" }),
  makeCoverPrimary: (url: string) =>
    request<{ coverImages: string[] }>("/account/cover/primary", { method: "POST", body: JSON.stringify({ url }) }),
  resubmitApplication: () => request<{ applicationStatus: string }>("/account/application/resubmit", { method: "POST" }),
  reapply: () => request<{ applicationStatus: string }>("/account/application/reapply", { method: "POST" }),
  withdrawApplication: () => request<{ applicationStatus: string }>("/account/application/withdraw", { method: "POST" }),
  acceptInvitation: (token?: string) => request<{ applicationStatus: string }>("/account/invitation/accept", { method: "POST", body: JSON.stringify({ token }) }),
  supportTickets: () => request<{ tickets: SupportTicketSummary[] }>("/account/support"),
  contactSupport: (body: { subject: string; message: string; category: string }) =>
    request<{ ticket: { id: string } }>("/account/support", { method: "POST", body: JSON.stringify(body) }),
  reactivateAccount: () => request<{ accountStatus: string }>("/account/reactivate", { method: "POST" }),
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
  bookingDistance: (id: string, fix?: { lat: number; lon: number; accuracy?: number }) =>
    request<{
      distance: {
        roadKm: number | null;
        etaMin: number | null;
        straightKm: number;
        source: "gps" | "saved";
        accuracyM: number | null;
      } | null;
    }>(`/bookings/${id}/distance`, { method: "POST", body: JSON.stringify(fix || {}) }),
  creator: (id: number) => request<{ creator: import("../types").Creator; liked: boolean; saved: boolean }>(`/creators/${id}`),
  creatorTrackRecord: (id: number) => request<{ trackRecord: TrackRecord }>(`/creators/${id}/track-record`),
  myCreatorProfile: () =>
    request<{ creator: import("../types").Creator }>("/creators/me"),
  updateMyPricing: (body: { priceValue?: number; storyPrice?: number | null; ugcPrice?: number | null; minPrice?: number | null }) =>
    request<{ creator: import("../types").Creator }>("/creators/me/pricing", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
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
    contentPlan?: import("../types").ContentPlan;
    durationMins?: number;
    deliverables?: import("../types").BookingDeliverable[];
    paymentType?: import("../types").PaymentType;
    barterDetails?: string;
    references?: import("../types").BookingReference[];
    payAfterConfirm?: boolean;
  }) =>
    request<{ booking: import("../types").Booking; bookings?: import("../types").Booking[]; skipped?: string[] }>("/bookings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  /** Starting terms for the brand's confirmation form. */
  bookingTermsDraft: (id: string) => request<{ terms: import("../types").BookingTerms }>(`/bookings/${id}/terms/draft`),
  sendBookingTerms: (id: string, terms: import("../types").BookingTerms) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/terms`, { method: "POST", body: JSON.stringify(terms) }),
  agreeBookingTerms: (id: string, version: number) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/terms/agree`, { method: "POST", body: JSON.stringify({ version }) }),
  askBookingTermChanges: (id: string, note: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/terms/changes`, { method: "POST", body: JSON.stringify({ note }) }),
  payBooking: (id: string, paymentMethod?: "upi" | "card" | "netbanking") =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/pay`, { method: "POST", body: JSON.stringify({ paymentMethod }) }),
  /** Uploads a reference image or video for a booking request (sent as raw bytes). */
  uploadReference: (file: File) =>
    request<{ file: { id: string; kind: "image" | "video"; name: string; size: number } }>("/references", {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name.slice(0, 80)) },
      body: file,
    }),
  updateMyProfile: (body: { name?: string; handle?: string; city?: string; portfolio?: string }) =>
    request<{ creator: import("../types").Creator; user: ApiUser }>("/creators/me/profile", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateMyDetails: (body: { gender?: "female" | "male" | "other" | null; languages?: string[]; audienceCities?: string[] }) =>
    request<{ creator: import("../types").Creator }>("/creators/me/details", { method: "PATCH", body: JSON.stringify(body) }),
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
      | "offer/decline"
      | "journey/start"
      | "journey/ping"
      | "balance-mode"
      | "check-in" | "deliver" | "revision" | "approve" | "rate" | "cancel" | "dispute" | "resolve"
      | "close-request" | "close-respond" | "confirm-shoot" | "extend-due",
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
  markShootDone: (id: string, dueAt?: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/shoot-done`, {
      method: "POST",
      body: JSON.stringify(dueAt ? { dueAt } : {}),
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
      peer: ChatPeer;
      messages: import("../types").ChatLine[];
    }>(`/messages/thread/${threadId}`),
  openThread: (body: { threadId?: string; peerCreatorId?: number; campaign?: string }) =>
    request<{
      threadId: string;
      bookingId?: string;
      campaign: string;
      peer: ChatPeer;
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
  /** Creator's live position (used for booking tracking and nearby matching). */
  updateCreatorLocation: (body: { city: string; label?: string; lat: number; lon: number; accuracy?: number }) =>
    request<{ creator: unknown }>("/creators/me/location", { method: "PATCH", body: JSON.stringify(body) }),
  journeyRoute: (id: string) =>
    request<{ coordinates: [number, number][] }>(`/bookings/${encodeURIComponent(id)}/journey/route`),
  trackBooking: (id: string) => request<BookingTrack>(`/bookings/${encodeURIComponent(id)}/track`),
  listNotifications: () => request<{ notifications: AppNotification[]; unread: number }>("/notifications"),
  markNotificationsRead: (ids?: string[]) =>
    request<{ ok: true }>("/notifications/read", { method: "POST", body: JSON.stringify({ ids }) }),
  pushKey: () => request<{ publicKey: string }>("/notifications/push-key"),
  subscribePush: (subscription: PushSubscriptionJSON) =>
    request<{ ok: true }>("/notifications/subscribe", { method: "POST", body: JSON.stringify(subscription) }),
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
  /** Neighbourhood, e.g. "Gachibowli" (reverse lookups only). */
  area?: string;
  street?: string;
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
  gender?: "female" | "male" | "other";
  languages?: string[];
  minFollowers?: number;
  minEngagement?: number;
  audienceCity?: string;
};

export type MatchedCreator = import("../types").Creator & {
  distanceKm: number | null;
  /** Travel time to the brand by road (router) or an estimate; nearest creators only. */
  etaMin?: number | null;
  roadKm?: number | null;
  etaSource?: "road" | "estimate";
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

export type AppNotification = {
  id: string;
  kind: "booking_new" | "booking_accepted" | "booking_declined" | "booking_started" | "booking_completed" | "booking_update";
  title: string;
  body: string;
  bookingId?: string;
  threadId?: string;
  createdAt: string;
  readAt?: string;
};

export type BookingTrack = {
  booking: {
    id: string;
    status: "pending" | "accepted" | "rejected" | "in_progress" | "completed" | "declined";
    deliverable: string;
    price: number;
    date: string;
    time?: string;
    bookingType?: "instant" | "scheduled";
    createdAt: string;
    startedAt?: string;
    completedAt?: string;
    threadId?: string;
  };
  creator: { id: number; name: string; image: string; handle: string; city: string } | null;
  creatorLocation: {
    lat: number;
    lon: number;
    updatedAt: string | null;
    /** GPS uncertainty in metres, when the device reported it. */
    accuracy: number | null;
    city: string;
  } | null;
  destination: { lat: number; lon: number; label: string } | null;
  route: {
    coordinates: [number, number][];
    distanceMeters: number;
    durationSeconds: number;
    provider: "osrm";
  } | null;
};
