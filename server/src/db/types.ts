export type Role = "brand" | "creator";

/** Where a user's marketplace application is in review. Separate from account access. */
export type ApplicationStatus =
  | "draft"
  | "submitted"
  | "pending_review"
  | "under_review"
  | "info_required"
  | "waitlisted"
  | "approved"
  | "rejected"
  | "withdrawn";

/** Whether the account may be used at all. Separate from application review. */
export type AccountStatus =
  | "restricted"
  | "active"
  | "suspended"
  | "blocked"
  | "deactivated"
  | "deletion_pending"
  | "deleted";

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
  /** Missing on accounts created before the admin system: treated as draft/restricted. */
  applicationStatus?: ApplicationStatus;
  accountStatus?: AccountStatus;
  /** Bumped to revoke every token issued to this user (block, password change). */
  tokenVersion?: number;
  phone?: string;
  phoneVerified?: boolean;
  identityVerified?: boolean;
  /** City used for admin filtering and waitlist capacity (lower-case key in cityKey). */
  city?: string;
  cityKey?: string;
  lastActiveAt?: string;
  /** All mandatory verification requirements for the role are currently met. */
  requirementsMet?: boolean;
};

export type OtpRecord = {
  email: string;
  codeHash: string;
  purpose: "verify" | "login";
  expiresAt: string;
  attempts: number;
};

export type AvailabilityDayOverride = "available" | "unavailable";

export type PersonalAvailabilityBlock = {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  time?: string;
};

export type GoogleCalendarLink = {
  connected: boolean;
  email?: string;
  connectedAt?: string;
  lastSyncedAt?: string;
  busyDates?: string[]; // YYYY-MM-DD
};

export type CreatorAvailability = {
  workingDays: number[];
  startTime: string;
  endTime: string;
  leadTime: string;
  sameDay: boolean;
  /** Per-day overrides keyed by YYYY-MM-DD */
  dayOverrides?: Record<string, AvailabilityDayOverride>;
  personalBlocks?: PersonalAvailabilityBlock[];
  googleCalendar?: GoogleCalendarLink;
};

export type CreatorProfile = {
  id: number;
  userId?: string;
  locationUpdatedAt?: string;
  /** GPS uncertainty of the last reported position, in metres. */
  locationAccuracy?: number;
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
  match: number;
  image: string;
  available: boolean;
  category: "influencer" | "ugc" | "affiliate";
  tags: string[];
  availability?: CreatorAvailability;
  /** Shared live location for Instant / map matching. */
  lat?: number;
  lon?: number;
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
  bookingType: BookingType;
  mode?: "instant" | "schedule";
  brief?: string;
  status: "pending" | "accepted" | "rejected" | "in_progress" | "completed" | "declined";
  creatorName?: string;
  campaignId?: string;
  workItemId?: string;
  threadId?: string;
  createdAt: string;
  startOtpHash?: string;
  startOtpExpiresAt?: string;
  startOtpAttempts?: number;
  startedAt?: string;
  /** Why the platform closed this booking (e.g. a party was suspended). */
  closedReason?: string;
  completedAt?: string;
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

/** A pop-up notification for one user (booking events and the like). */
export type AppNotification = {
  id: string;
  userId: string;
  kind:
    | "booking_new"
    | "booking_accepted"
    | "booking_declined"
    | "booking_started"
    | "booking_completed"
    | "account_update";
  title: string;
  body: string;
  bookingId?: string;
  threadId?: string;
  createdAt: string;
  readAt?: string;
  /** Same key → the notification is created once (idempotent retries). */
  dedupeKey?: string;
};

/** A browser's Web Push subscription, so notifications arrive with the app closed. */
export type PushSubscriptionRecord = {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: string;
};
