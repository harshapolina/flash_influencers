import { Capacitor } from "@capacitor/core";

function resolveApiBase() {
  if (import.meta.env.VITE_API_URL) return import.meta.env.VITE_API_URL;
  if (Capacitor.isNativePlatform()) {
    // USB devices use adb reverse → localhost. Emulator can use 10.0.2.2.
    return "http://localhost:3001/api";
  }
  return "/api";
}

const API_BASE = resolveApiBase();
/** Native: try localhost first (adb reverse), then configured LAN IP, then emulator. */
const API_BASES = Capacitor.isNativePlatform()
  ? Array.from(
      new Set(
        ["http://localhost:3001/api", API_BASE, "http://10.0.2.2:3001/api"].filter(Boolean),
      ),
    )
  : [API_BASE];
const TOKEN_KEY = "orbitly.token";
const REFRESH_KEY = "orbitly.refresh";
const TOKEN_SAVED_AT_KEY = "orbitly.token.savedAt";
const USER_KEY = "orbitly.user";
/** Keep the signed-in session for 30 days without re-login. */
const TOKEN_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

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

function sessionStillValid(savedAt: number) {
  if (!savedAt) return true;
  return Date.now() - savedAt <= TOKEN_MAX_AGE_MS;
}

export function getToken() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return null;
  const savedAt = Number(localStorage.getItem(TOKEN_SAVED_AT_KEY) || "0");
  if (!sessionStillValid(savedAt)) {
    clearSession();
    return null;
  }
  return token;
}

export function getCachedUser(): ApiUser | null {
  if (!getToken()) return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ApiUser;
  } catch {
    return null;
  }
}

export function setCachedUser(user: ApiUser | null) {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(TOKEN_SAVED_AT_KEY);
  localStorage.removeItem(USER_KEY);
}

export function setToken(token: string | null, refreshToken?: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TOKEN_SAVED_AT_KEY, String(Date.now()));
    if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
  } else {
    clearSession();
  }
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let res: Response | null = null;
  for (const base of API_BASES) {
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 5000);
      try {
        res = await fetch(`${base}${path}`, {
          ...options,
          headers,
          signal: ctrl.signal,
        });
      } finally {
        window.clearTimeout(timer);
      }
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
  let data = await res.json().catch(() => ({}));
  if (res.status === 401 && getRefreshToken() && !path.startsWith("/auth/")) {
    try {
      const refreshed = await fetch(`${API_BASES[0]}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: getRefreshToken() }),
      }).then((r) => r.json());
      if (refreshed?.token) {
        setToken(refreshed.token, refreshed.refreshToken);
        if (refreshed.user) setCachedUser(refreshed.user);
        headers.set("Authorization", `Bearer ${refreshed.token}`);
        res = await fetch(`${API_BASES[0]}${path}`, { ...options, headers });
        data = await res.json().catch(() => ({}));
      }
    } catch {
      /* fall through */
    }
  }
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
    request<{ token: string; refreshToken?: string; user: ApiUser }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string; role?: "brand" | "creator" }) =>
    request<{ token: string; refreshToken?: string; user: ApiUser }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  googleLogin: (body: { idToken: string; role?: "brand" | "creator" }) =>
    request<{
      token?: string;
      refreshToken?: string;
      user?: ApiUser;
      needsRole?: boolean;
      email?: string;
      name?: string;
    }>("/auth/google", { method: "POST", body: JSON.stringify(body) }),
  demoLogin: (role: "brand" | "creator") =>
    request<{ token: string; refreshToken?: string; user: ApiUser }>("/auth/demo-login", {
      method: "POST",
      body: JSON.stringify({ role }),
    }),
  sendOtp: (email: string, purpose: "verify" | "login" | "reset" = "verify") =>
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
    request<{ verified: boolean; token?: string; refreshToken?: string; user?: ApiUser }>(
      "/auth/otp/verify",
      {
        method: "POST",
        body: JSON.stringify({ email, code }),
      },
    ),
  refreshSession: (refreshToken: string) =>
    request<{ token: string; refreshToken: string; user: ApiUser }>("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    }),
  logout: (refreshToken?: string | null) =>
    request<{ ok: boolean }>("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refreshToken: refreshToken || undefined }),
    }),
  forgotPassword: (email: string) =>
    request<{ ok: boolean; message: string }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  resetPassword: (body: { email: string; code: string; password: string }) =>
    request<{ ok: boolean; message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteAccount: () => request<{ ok: boolean }>("/auth/me", { method: "DELETE" }),
  me: () => request<{ user: ApiUser }>("/auth/me"),
  brandDashboard: () =>
    request<{
      brand: ApiUser & { displayName: string; initials: string };
      stats: {
        activeBookings: number;
        pendingRequests: number;
        upcomingCollaborations: number;
        completedCollaborations: number;
        activeCampaigns: number;
        totalCreators: number;
        savedCreators: number;
        unreadMessages: number;
        totalSpending: number;
        pendingApprovals: number;
        pendingDeliverables: number;
      };
      featuredCampaign: {
        id: string;
        title: string;
        status: string;
        progress: number;
        creatorsConfirmed: string;
        due: string;
        deliverables?: string;
        image?: string | null;
      } | null;
      attention: Array<{
        icon: string;
        title: string;
        detail: string;
        action: string;
        tone: string;
        flow: string;
        bookingId?: string;
      }>;
      applications: Array<{
        bookingId: string;
        creatorId: number;
        creatorName: string;
        creatorImage: string;
        niche: string;
        followers: string;
        price: string;
        deliverable: string;
        campaignTitle: string;
        match: number | null;
      }>;
      collaborating: Array<{
        creatorId: number;
        name: string;
        image: string;
        status: string;
        bookingId: string;
        presence: string;
      }>;
      activity: Array<{
        icon: string;
        title: string;
        detail: string;
        time: string;
        flow: string;
      }>;
      performance: {
        reachLabel: string;
        reachDeltaLabel: string | null;
        viewsLabel: string;
        engagementLabel: string;
        clicksLabel: string;
        conversionsLabel: string;
        note: string;
      };
      recentBookings: import("../types").Booking[];
      recentMessages: unknown[];
      savedCreatorIds: number[];
      likedCreatorIds: number[];
    }>("/brands/dashboard"),
  recommendedCreators: (params: Record<string, string | number> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => qs.set(k, String(v)));
    return request<{
      creators: import("../types").Creator[];
      scoring: string;
    }>(`/brands/recommended-creators?${qs.toString()}`);
  },
  paymentsStatus: () =>
    request<{ provider: string; configured: boolean; keyId: string | null }>("/payments/status"),
  createPaymentOrder: (bookingId: string) =>
    request<{
      mode: string;
      keyId?: string;
      orderId?: string;
      amount?: number;
      currency?: string;
      paymentId: string;
      message?: string;
    }>("/payments/create-order", {
      method: "POST",
      body: JSON.stringify({ bookingId }),
    }),
  verifyPayment: (body: {
    bookingId: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) =>
    request<{ booking: import("../types").Booking; paid: boolean }>("/payments/verify", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  devSettlePayment: (bookingId: string) =>
    request<{ booking: import("../types").Booking; paid: boolean; mode: string }>(
      "/payments/dev-settle",
      { method: "POST", body: JSON.stringify({ bookingId }) },
    ),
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
  listCreators: (params: Record<string, string | number | boolean>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v === undefined || v === null || v === "") return;
      qs.set(k, String(v));
    });
    return request<{
      creators: import("../types").Creator[];
      total: number;
      likedIds: number[];
      savedIds: number[];
      search?: { lat: number; lon: number; radiusKm: number } | null;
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
    instantAvailable?: boolean;
    lat?: number;
    lon?: number;
    locationLabel?: string;
    serviceRadiusKm?: number;
  }) =>
    request<{ creator: import("../types").Creator }>("/creators/me/availability", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateCreatorLocation: (body: {
    lat: number;
    lon: number;
    locationLabel?: string;
    serviceRadiusKm?: number;
    instantAvailable?: boolean;
    available?: boolean;
  }) =>
    request<{ creator: import("../types").Creator }>("/creators/me/location", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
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
    deliverable: string;
    price?: number;
    date: string;
    time?: string;
    location: string;
    destinationLat?: number;
    destinationLon?: number;
    destinationBuilding?: string;
    destinationFloor?: string;
    destinationLandmark?: string;
    mode?: "instant" | "schedule";
    bookingType?: import("../types").BookingType;
    brief?: string;
    multiplier?: number;
  }) =>
    request<{ booking: import("../types").Booking }>("/bookings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listBookings: () => request<{ bookings: import("../types").Booking[] }>("/bookings"),
  updateBookingStatus: (
    id: string,
    status: "accepted" | "rejected" | "completed" | "cancelled",
  ) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  acceptBooking: (id: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "accepted" }),
    }),
  declineBooking: (id: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "rejected" }),
    }),
  issueBookingStartOtp: (id: string) =>
    request<{ booking: import("../types").Booking; code: string; expiresAt: string }>(
      `/bookings/${id}/start-otp`,
      { method: "POST" },
    ),
  verifyBookingStart: (id: string, code: string) =>
    request<{ booking: import("../types").Booking }>(`/bookings/${id}/verify-start`, {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  bookingTracking: (id: string) =>
    request<{
      booking: import("../types").Booking;
      tracking: {
        status: string;
        lastLocation: import("../types").BookingLocationPoint | null;
        trail: import("../types").BookingLocationPoint[];
        startedAt: string | null;
        elapsedMinutes: number;
        startOtpCode: string | null;
        startOtpExpiresAt: string | null;
        route: import("../types").BookingRoute | null;
      };
    }>(`/bookings/${id}/tracking`),
  pingBookingLocation: (id: string, lat: number, lon: number, accuracy?: number) =>
    request<{
      booking: import("../types").Booking;
      point: import("../types").BookingLocationPoint;
      route: import("../types").BookingRoute | null;
      notified?: boolean;
    }>(`/bookings/${id}/location`, {
      method: "POST",
      body: JSON.stringify({ lat, lon, accuracy }),
    }),
  startBookingJourney: (id: string, point?: { lat: number; lon: number }) =>
    request<{
      booking: import("../types").Booking;
      route: import("../types").BookingRoute | null;
    }>(`/bookings/${id}/journey/start`, {
      method: "POST",
      body: JSON.stringify(point || {}),
    }),
  confirmBookingArrival: (
    id: string,
    body?: { lat?: number; lon?: number; manual?: boolean },
  ) =>
    request<{ booking: import("../types").Booking; codeIssuedToBrand?: boolean }>(
      `/bookings/${id}/arrive`,
      {
        method: "POST",
        body: JSON.stringify(body || {}),
      },
    ),
  listNotifications: () =>
    request<{
      notifications: import("../types").AppNotification[];
      unreadCount: number;
      provider: string;
    }>("/notifications"),
  markNotificationsRead: () =>
    request<{ updated: number }>("/notifications/read-all", { method: "POST" }),
  registerPushToken: (token: string, platform: "web" | "android" | "ios" = "web") =>
    request<{ registered: boolean }>(`/notifications/register`, {
      method: "POST",
      body: JSON.stringify({ token, platform }),
    }),
  notificationStatus: () =>
    request<{ fcmConfigured: boolean; provider: string }>("/notifications/status"),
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
  sendThreadMessage: (threadId: string, text: string) =>
    request<{ message: import("../types").ChatLine }>(`/messages/thread/${threadId}/send`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  earnings: () => request<any>("/earnings"),
  withdraw: () => request<{ ok: boolean; available: number }>("/earnings/withdraw", { method: "POST" }),
  searchPlaces: (q: string) =>
    request<{ places: PlaceResult[]; provider?: string }>(`/places?q=${encodeURIComponent(q)}`),
  reversePlace: (lat: number, lon: number) =>
    request<{ place: PlaceResult }>(`/places/reverse?lat=${lat}&lon=${lon}`),
  geocodePlace: (q: string) =>
    request<{ place: PlaceResult }>(`/places/geocode?q=${encodeURIComponent(q)}`),
  placesStatus: () =>
    request<{ nominatim: boolean; googleMaps: boolean; providers: string[] }>("/places/status"),
  instagramAuthUrl: () => request<{ url: string }>("/social/instagram/start"),
  connectSocial: (body: { platform: "instagram" | "youtube"; handle: string }) =>
    request<{ account: SocialAccount; user: ApiUser }>("/social/connect", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  disconnectSocial: (platform: "instagram" | "youtube") =>
    request<{ user: ApiUser }>(`/social/${platform}`, { method: "DELETE" }),
  getCart: () =>
    request<{
      cart: {
        id: string;
        brandUserId: string;
        items: import("../types").ScheduleCartItem[];
        updatedAt: string;
      };
      total: number;
      count: number;
    }>("/cart"),
  addCartItem: (body: {
    creatorId: number;
    deliverable: string;
    price: number;
    date: string;
    time?: string;
    location: string;
    destinationLat?: number;
    destinationLon?: number;
    destinationBuilding?: string;
    destinationFloor?: string;
    destinationLandmark?: string;
    brief?: string;
  }) =>
    request<{
      cart: { items: import("../types").ScheduleCartItem[] };
      item: import("../types").ScheduleCartItem;
      total: number;
      count: number;
    }>("/cart/items", { method: "POST", body: JSON.stringify(body) }),
  removeCartItem: (itemId: string) =>
    request<{ cart: { items: import("../types").ScheduleCartItem[] }; count: number }>(
      `/cart/items/${itemId}`,
      { method: "DELETE" },
    ),
  clearCart: () =>
    request<{ cart: { items: import("../types").ScheduleCartItem[] }; count: number }>("/cart", {
      method: "DELETE",
    }),
  submitCart: () =>
    request<{
      bookings: import("../types").Booking[];
      submitted: number;
      note: string;
    }>("/cart/submit", { method: "POST" }),
  submitDeliverable: (body: {
    title: string;
    url?: string;
    notes?: string;
    campaignId?: string;
    bookingId?: string;
    workItemId?: string;
  }) =>
    request<{ deliverable: import("../types").DeliverableSubmission }>("/campaigns/deliverables", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listDeliverables: (params: { campaignId?: string; bookingId?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.campaignId) qs.set("campaignId", params.campaignId);
    if (params.bookingId) qs.set("bookingId", params.bookingId);
    const suffix = qs.toString() ? `?${qs}` : "";
    return request<{ deliverables: import("../types").DeliverableSubmission[] }>(
      `/campaigns/deliverables${suffix}`,
    );
  },
  reviewDeliverable: (
    id: string,
    body: {
      status: "approved" | "revision_requested" | "rejected";
      revisionNotes?: string;
    },
  ) =>
    request<{ deliverable: import("../types").DeliverableSubmission }>(
      `/campaigns/deliverables/${id}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),
  createReview: (body: { bookingId: string; rating: number; comment?: string }) =>
    request<{ review: { id: string; rating: number } }>("/reviews", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  reportCreator: (body: {
    reason: string;
    details?: string;
    targetCreatorId?: number;
    targetUserId?: string;
    bookingId?: string;
  }) =>
    request<{ report: { id: string }; message: string }>("/reviews/report", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

export type PlaceResult = {
  id: string | number;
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
};
