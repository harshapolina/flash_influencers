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
  grandfathered?: boolean;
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
  /** The lowest price the creator accepts for a reel; brands can't offer less. */
  minPrice?: number;
  /** Starting prices for the other packages (the reel price is priceValue). */
  storyPrice?: number;
  ugcPrice?: number;
  match: number;
  image: string;
  /** Profile photo (circle). Uploaded by the creator. */
  avatar?: string;
  /** Swipeable cover photos (4:5) shown on the brand card and profile; the first is the card image. */
  coverImages?: string[];
  available: boolean;
  category: "influencer" | "ugc" | "affiliate";
  tags: string[];
  availability?: CreatorAvailability;
  /** Details brands can filter by. */
  gender?: "female" | "male" | "other";
  languages?: string[];
  /** Cities where most of the creator's audience is. */
  audienceCities?: string[];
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
  status: BookingStatus;
  creatorName?: string;
  campaignId?: string;
  workItemId?: string;
  threadId?: string;
  createdAt: string;
  startOtpHash?: string;
  startOtpExpiresAt?: string;
  otpAttempts?: number;
  startedAt?: string;
  completedAt?: string;

  // ── payment protection (see services/escrow.ts) ──
  /** Creator's listed price for the package. */
  listPrice?: number;
  /** The creator's minimum for this package when the request was made. */
  minPrice?: number;
  /** Agreed creator fee (after any negotiation). `price` stays the brand's all-in total. */
  creatorFee?: number;
  brandFeeRate?: number;
  commissionRate?: number;
  offers?: BookingOffer[];
  payments?: BookingPayment[];
  expiresAt?: string;
  acceptedAt?: string;
  /** Exact shoot spot. */
  geo?: { lat: number; lon: number };
  checkIn?: { at: string; lat: number; lon: number; accuracy: number; distanceM: number };
  delivery?: { at: string; link?: string; note?: string };
  deliveredAt?: string;
  autoApproveAt?: string;
  autoApproved?: boolean;
  revisionsUsed?: number;
  revisionsIncluded?: number;
  revisionNote?: string;
  lastRevisionAt?: string;
  cancel?: { by: Role; reason: string; at: string };
  /** Once the shoot has started, closing early needs both sides: one asks, the other agrees. */
  closeRequest?: { by: Role; reason: string; at: string };
  dispute?: { by: Role; reason: string; at: string; resolution?: string; resolvedAt?: string };
  statusBeforeDispute?: BookingStatus;
  closedReason?: string;
  rating?: number;
  /** Two-way shoot codes for the start and the end of an on-site shoot (see escrow.verifyHandshake). */
  handshake?: Handshake;
  /** Area-level place the creator sees before accepting; the street and pin are revealed on accept. */
  locationArea?: string;
  /** Several creators asked at once: the first to accept gets it, the rest are closed as "filled". */
  groupId?: string;
  groupSize?: number;
  /** Set on a group member closed because another creator accepted: that booking's id. */
  filledBy?: string;
  /** Creator's trip to the shoot spot, shared live with the brand. */
  journey?: BookingJourney;
  /** How the brand settles the balance at the end: through Orbitly (default) or paid to the creator directly. */
  balanceMode?: "app" | "direct";
  /** Where the content goes: posted on the creator's page (collab), edited video for the brand's page, or raw footage. */
  contentPlan?: ContentPlan;
  /** How long the brand needs the creator on the shoot, in minutes. */
  durationMins?: number;
  /** Shoot confirmed: the shoot payment is held and the creator's token share released. Delivery comes next. */
  shotAt?: string;
  /** Creator tapped "Shoot done"; the brand confirms (or it confirms itself after 2h). */
  wrappedAt?: string;
  /** When the creator said the content would be ready. */
  contentDueAt?: string;
  /** Set once the "reel due soon" reminder has gone out. */
  dueReminderSentAt?: string;
  /** Times the brand gave more time after the due date. */
  dueExtensions?: number;
  /** Everything the brand asked for, with how many of each. */
  deliverables?: BookingDeliverable[];
  /** Paid, barter (product or service instead of money) or both. */
  paymentType?: PaymentType;
  barterDetails?: string;
  /** Reference links, images and videos from the brand. */
  references?: BookingReference[];
  /**
   * Set on bookings that are paid after acceptance: the brand sends the final details, the creator
   * agrees, then the brand pays the token. Older bookings (token paid on request) don't have it.
   */
  confirm?: BookingConfirm;
};

export type DeliverableType =
  | "brand_video"
  | "collab_reel"
  | "promotion"
  | "story"
  | "business_visit"
  | "product_review"
  | "content_creation"
  | "other";
export type BookingDeliverable = { type: DeliverableType; qty: number };
export type PaymentType = "paid" | "barter" | "paid_barter";
export type BookingReference = { kind: "link" | "image" | "video"; url?: string; fileId?: string; name?: string };

export type Party = "brand" | "creator";
/** The detailed terms both sides confirm after the creator accepts and before the brand pays. */
export type BookingTerms = {
  deliverables: BookingDeliverable[];
  /** Whose account the content goes up on. */
  publishOn: "brand" | "creator" | "both" | "none";
  script: Party;
  shooting: Party;
  editing: Party;
  equipment: Party;
  rawFootage: boolean;
  revisions: number;
  deliveryDate?: string;
  publishDate?: string;
  approvalRequired: boolean;
  usageRights: "none" | "organic" | "ads" | "full";
  usageMonths: number;
  /** Who covers travel: nobody (none needed), the brand or the creator. */
  travel: "none" | "brand" | "creator";
  travelAmount?: number;
  barterDetails?: string;
  notes?: string;
};
export type BookingConfirm = {
  terms?: BookingTerms;
  /** Goes up every time the brand sends the terms, so the creator agrees to a specific version. */
  version: number;
  sentAt?: string;
  creatorAgreedAt?: string;
  changesNote?: string;
  changesAt?: string;
  paidAt?: string;
  /** If the details aren't confirmed and paid by then, the booking lapses. */
  deadlineAt?: string;
};

export type ContentPlan = "creator" | "brand" | "raw";

export type BookingJourney = {
  startedAt: string;
  last?: { lat: number; lon: number; accuracy: number; at: string };
  distanceM?: number;
  etaMin?: number;
  /** Distance by road to the shoot spot, and whether the ETA came from the road router or an estimate. */
  roadM?: number;
  etaSource?: "road" | "estimate";
  arrivedAt?: string;
};

/**
 * Each side has its own 6-digit code and reads it out to the other, who types it in.
 * `codes.brand` is shown to the brand; `enteredBy.brand` means the brand typed the creator's code.
 */
export type Handshake = {
  phase: "start" | "end";
  codes: { brand: string; creator: string };
  enteredBy: { brand?: string; creator?: string };
  attempts: { brand: number; creator: number };
  issuedAt: string;
  /** End phase: when the creator tapped "Shoot completed", which brings up the end codes on both phones. */
  wrapAt?: string;
};

export type BookingStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "in_progress"
  | "delivered"
  | "completed"
  | "declined"
  | "expired"
  | "cancelled"
  | "disputed"
  | "refunded"
  | "filled";

export type BookingOffer = {
  id: string;
  by: Role;
  amount: number;
  note: string;
  at: string;
  status: "open" | "accepted" | "countered" | "declined";
};

export type BookingPayment = {
  id: string;
  kind: "token" | "topup" | "balance" | "refund" | "payout" | "cancellation_fee" | "direct" | "commission_due";
  amount: number;
  label: string;
  at: string;
  method: "demo" | "razorpay";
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
  /** "offer" = a price proposal card, "deal" = a booking update shown as a centred note. */
  kind?: "text" | "offer" | "deal";
  meta?: { bookingId: string; offerId?: string; amount?: number; by?: Role };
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
    | "booking_update"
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
