export type Role = "brand" | "creator";

export type User = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  googleId?: string;
  avatarUrl?: string;
  authProvider?: "password" | "google" | "apple";
  role: Role;
  emailVerified: boolean;
  onboardingDone: boolean;
  onboardingStep: number;
  onboardingPhase: "common" | "role";
  profile: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type OtpRecord = {
  email: string;
  codeHash: string;
  purpose: "verify" | "login" | "reset";
  expiresAt: string;
  attempts: number;
};

export type RefreshTokenRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt?: string;
  createdAt: string;
};

export type PaymentRecord = {
  id: string;
  bookingId: string;
  brandUserId: string;
  amountPaise: number;
  currency: string;
  status: "created" | "pending" | "paid" | "failed" | "refunded";
  provider: "razorpay" | "dev";
  orderId?: string;
  paymentId?: string;
  createdAt: string;
  paidAt?: string;
};

export type CreatorAvailability = {
  workingDays: number[];
  startTime: string;
  endTime: string;
  leadTime: string;
  sameDay: boolean;
};

export type CreatorSocialSummary = {
  primaryPlatform?: "instagram" | "youtube" | "facebook" | "linkedin";
  ownershipVerified: boolean;
  connectionStatus:
    | "manual"
    | "connected"
    | "verified"
    | "analytics_granted"
    | "sync_failed"
    | "disconnected";
  handle?: string;
  profileUrl?: string;
  followersCount?: number | null;
  followersLabel?: string | null;
  engagementRate?: number | null;
  engagementLabel?: string | null;
  avgViews?: number | null;
  avgViewsLabel?: string | null;
  lastSyncedAt?: string;
  recentThumbnails?: string[];
};

export type CreatorProfile = {
  id: number;
  userId?: string;
  name: string;
  handle: string;
  city: string;
  niche: string;
  followers: string;
  followersCount: number;
  engagement: string;
  views: string;
  price: string;
  priceValue: number;
  /** Compatibility score when computable; otherwise omit/null — never invent. */
  match: number;
  image: string;
  available: boolean;
  category: "influencer" | "ugc" | "affiliate";
  tags: string[];
  availability?: CreatorAvailability;
  /** Operating location (not residential). */
  lat?: number;
  lon?: number;
  locationLabel?: string;
  serviceRadiusKm?: number;
  instantAvailable?: boolean;
  lastLiveAt?: string;
  /** GeoJSON Point [lon, lat] for 2dsphere queries. */
  location?: { type: "Point"; coordinates: [number, number] };
  /** Denormalized social metrics for Brand marketplace cards. */
  socialSummary?: CreatorSocialSummary;
};

export type BookingType = "instant" | "scheduled";

export type Campaign = {
  id: string;
  ownerUserId?: string;
  title: string;
  brand: string;
  pay: string;
  type: string;
  color: string;
  icon: string;
  tags: string[];
  applyBy: string;
  match: number;
  status: "active" | "applications" | "completed";
  progress: number;
  creatorsConfirmed: string;
  due: string;
  deliverables: string;
  needsAttention?: string;
  bookingId?: string;
  bookingMode?: "instant" | "schedule";
  location?: string;
  brief?: string;
  source?: "seed" | "booking";
};

export type BookingLocationPoint = {
  lat: number;
  lon: number;
  at: string;
  byRole: "brand" | "creator";
};

export type Booking = {
  id: string;
  brandUserId: string;
  brandName: string;
  creatorId: number;
  creatorUserId?: string;
  deliverable: string;
  price: number;
  date: string;
  time?: string;
  location: string;
  destinationLat?: number;
  destinationLon?: number;
  bookingType: BookingType;
  mode?: "instant" | "schedule";
  brief?: string;
  status:
    | "pending"
    | "accepted"
    | "rejected"
    | "on_the_way"
    | "nearby"
    | "arrived"
    | "in_progress"
    | "completed"
    | "declined"
    | "expired"
    | "cancelled";
  creatorName?: string;
  campaignId?: string;
  workItemId?: string;
  threadId?: string;
  createdAt: string;
  startOtpHash?: string;
  startOtpExpiresAt?: string;
  /** Brand-visible start PIN until verified/expired (Uber-style). */
  startOtpCode?: string;
  startedAt?: string;
  journeyStartedAt?: string;
  arrivedAt?: string;
  completedAt?: string;
  lastLocation?: BookingLocationPoint;
  locationTrail?: BookingLocationPoint[];
  locationAccuracyM?: number;
  routeDistanceMeters?: number;
  routeDurationSeconds?: number;
  routeDistanceText?: string;
  routeDurationText?: string;
  routePolyline?: string;
  routeUpdatedAt?: string;
  lastBrandNotifyAt?: string;
  destinationBuilding?: string;
  destinationFloor?: string;
  destinationLandmark?: string;
  trackingActive?: boolean;
  paymentStatus?: "unpaid" | "pending" | "paid" | "failed" | "refunded";
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  startOtpAttempts?: number;
  expiresAt?: string;
};

export type DeviceToken = {
  id: string;
  userId: string;
  token: string;
  platform: "web" | "android" | "ios";
  updatedAt: string;
};

export type Message = {
  id: string;
  userId: string;
  peerUserId?: string;
  peerCreatorId?: number;
  peerName?: string;
  peerImage?: string;
  preview: string;
  campaign: string;
  time: string;
  unread: number;
  category: "campaigns" | "general";
  threadId?: string;
  bookingId?: string;
};

export type ChatMessage = {
  id: string;
  threadId: string;
  senderUserId: string;
  text: string;
  createdAt: string;
};

export type ChatLine = {
  id: string;
  threadKey: string;
  senderUserId: string;
  peerCreatorId: number;
  text: string;
  createdAt: string;
};

export type WorkItem = {
  id: string;
  creatorUserId: string;
  brand: string;
  title: string;
  status: string;
  progress: number;
  color: string;
  due: string;
  bucket: "active" | "applications" | "completed";
  campaignId?: string;
  bookingId?: string;
  brandUserId?: string;
  mode?: "instant" | "schedule";
  needsAccept?: boolean;
  threadId?: string;
  pay?: string;
  location?: string;
  brief?: string;
};

export type Transaction = {
  id: string;
  creatorUserId: string;
  name: string;
  desc: string;
  amount: string;
  status: string;
  createdAt: string;
  brand?: string;
  client?: string;
  business?: string;
  campaignId?: string;
};

export type UserPrefs = {
  userId: string;
  likedCreatorIds: number[];
  savedCreatorIds: number[];
  savedCampaignIds: string[];
  appliedCampaignIds: string[];
};

export type CartItem = {
  id: string;
  creatorId: number;
  creatorName?: string;
  creatorImage?: string;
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
};

export type ScheduleCart = {
  id: string;
  brandUserId: string;
  items: CartItem[];
  updatedAt: string;
};

export type DeliverableSubmission = {
  id: string;
  campaignId?: string;
  bookingId?: string;
  workItemId?: string;
  creatorUserId: string;
  brandUserId: string;
  title: string;
  url?: string;
  notes?: string;
  status: "submitted" | "revision_requested" | "approved" | "rejected";
  revisionNotes?: string;
  createdAt: string;
  updatedAt: string;
};

export type ReviewRecord = {
  id: string;
  bookingId: string;
  fromUserId: string;
  toUserId?: string;
  toCreatorId?: number;
  rating: number;
  comment?: string;
  createdAt: string;
};

export type ReportRecord = {
  id: string;
  reporterUserId: string;
  targetUserId?: string;
  targetCreatorId?: number;
  bookingId?: string;
  reason: string;
  details?: string;
  status: "open" | "reviewed" | "closed";
  createdAt: string;
};

export type Database = {
  users: User[];
  otps: OtpRecord[];
  creators: CreatorProfile[];
  campaigns: Campaign[];
  bookings: Booking[];
  messages: Message[];
  chatMessages: ChatMessage[];
  workItems: WorkItem[];
  transactions: Transaction[];
  prefs: UserPrefs[];
};
