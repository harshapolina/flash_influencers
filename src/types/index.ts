export type IconName =
  | "back"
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
  | "mic"
  | "phone"
  | "mic-off"
  | "lock"
  | "volume";

export type OnboardingRole = "brand" | "creator";

export type BrandTab = "Home" | "Explore" | "Campaigns" | "Inbox" | "Profile";
export type CreatorTab = "Home" | "Opportunities" | "Work" | "Earnings" | "Inbox";

/** Secondary screens from Figma Make (`PrototypeFlowScreen`). */
export type FlowName =
  | "notifications"
  | "saved-creators"
  | "saved-opportunities"
  | "campaign-create"
  | "brand-campaign"
  | "creator-campaign"
  | "submissions"
  | "applications"
  | "payment"
  | "brand-analytics"
  | "creator-analytics"
  | "invite"
  | "ai-assistant"
  | "opportunity"
  | "withdraw"
  | "transactions"
  | "brief-preview"
  | "profile-section";

export type AppFlow = {
  name: FlowName;
  title?: string;
  context?: string;
  role?: OnboardingRole;
};

export type AvailabilityDayOverride = "available" | "unavailable";

export type PersonalAvailabilityBlock = {
  id: string;
  date: string;
  title: string;
  time?: string;
};

export type GoogleCalendarLink = {
  connected: boolean;
  email?: string;
  connectedAt?: string;
  lastSyncedAt?: string;
  busyDates?: string[];
};

export type CreatorAvailability = {
  workingDays: number[];
  startTime: string;
  endTime: string;
  leadTime: string;
  sameDay: boolean;
  dayOverrides?: Record<string, AvailabilityDayOverride>;
  personalBlocks?: PersonalAvailabilityBlock[];
  googleCalendar?: GoogleCalendarLink;
};

export type Creator = {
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
  /** The lowest price this creator accepts; brands can't offer less. */
  minPrice?: number;
  storyPrice?: number;
  ugcPrice?: number;
  match: number;
  image: string;
  /** Profile photo (circle), separate from the cover photos. */
  avatar?: string;
  /** Swipeable 4:5 cover photos; the first is the card image. */
  coverImages?: string[];
  available: boolean;
  category: "influencer" | "ugc" | "affiliate";
  tags: string[];
  availability?: CreatorAvailability;
  /** Live map pin — set when the creator has shared a real location. */
  lat?: number;
  lon?: number;
  /** True when Instagram/YouTube (or similar) is connected on their account. */
  socialVerified?: boolean;
  platforms?: string[];
  /** Details brands can filter by. */
  gender?: "female" | "male" | "other";
  languages?: string[];
  audienceCities?: string[];
};

export type BookingType = "instant" | "scheduled";

export type Campaign = {
  id: string;
  title: string;
  brand: string;
  pay: string;
  type: string;
  color: string;
  icon: string;
  tags: string[];
  applyBy: string;
  match?: number;
  bookingId?: string;
  bookingMode?: "instant" | "schedule";
  location?: string;
  brief?: string;
  source?: "seed" | "booking";
  deliverables?: string;
  status?: "active" | "applications" | "completed";
  progress?: number;
  creatorsConfirmed?: string;
  due?: string;
  needsAttention?: string;
};

export type BrandCampaign = {
  id: string;
  title: string;
  brand: string;
  status: "active" | "applications" | "completed";
  progress: number;
  creatorsConfirmed: string;
  due: string;
  deliverables: string;
  needsAttention?: string;
};

export type InboxMessage = {
  id: string;
  creatorId?: number;
  creatorName?: string;
  creatorImage?: string;
  peerUserId?: string;
  preview: string;
  campaign: string;
  time: string;
  unread: number;
  category: "campaigns" | "general";
  threadId?: string;
  bookingId?: string;
};

export type ChatLine = {
  id: string;
  senderUserId: string;
  text: string;
  createdAt: string;
  mine: boolean;
  kind?: "text" | "offer" | "deal";
  meta?: { bookingId: string; offerId?: string; amount?: number; by?: "brand" | "creator" };
};

export type Booking = {
  id: string;
  creatorId: number;
  brandName?: string;
  deliverable: string;
  price: number;
  date: string;
  time?: string;
  location: string;
  bookingType?: BookingType;
  mode?: "instant" | "schedule";
  brief?: string;
  status: BookingStatus;
  creatorName?: string;
  campaignId?: string;
  workItemId?: string;
  threadId?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;

  // ── payment protection (server/src/services/escrow.ts) ──
  listPrice?: number;
  minPrice?: number;
  creatorFee?: number;
  brandFeeRate?: number;
  commissionRate?: number;
  offers?: BookingOffer[];
  payments?: BookingPayment[];
  money?: BookingMoney;
  expiresAt?: string;
  acceptedAt?: string;
  geo?: { lat: number; lon: number };
  checkIn?: { at: string; lat: number; lon: number; accuracy: number; distanceM: number };
  /** Two-way shoot codes: your own code to read out, and whether each side has entered the other's. */
  handshake?: BookingHandshake;
  /** True while the creator hasn't accepted: `location` is only the area and `geo` is withheld. */
  locationHidden?: boolean;
  /** Several creators asked at once: the first to accept gets it, the rest are closed as "filled". */
  groupId?: string;
  groupSize?: number;
  /** Set on a group member closed because another creator accepted: that booking's id. */
  filledBy?: string;
  /** Creator's trip to the shoot spot, shared live with the brand. */
  journey?: BookingJourney;
  /** How the brand settles the balance at the end: through TheHype (default) or paid to the creator directly. */
  balanceMode?: "app" | "direct";
  /** Where the content goes: creator's page (collab), edited video for the brand's page, or raw footage. */
  contentPlan?: ContentPlan;
  /** How long the brand needs the creator on the shoot, in minutes. */
  durationMins?: number;
  /** Shoot confirmed: shoot payment held, token share released, delivery is next. */
  shotAt?: string;
  /** Creator tapped "Shoot done"; the brand confirms (or it confirms itself after 2h). */
  wrappedAt?: string;
  /** When the creator said the content would be ready. */
  contentDueAt?: string;
  dueExtensions?: number;
  /** Everything the brand asked for, with how many of each. */
  deliverables?: BookingDeliverable[];
  paymentType?: PaymentType;
  barterDetails?: string;
  references?: BookingReference[];
  /** Pay-after-acceptance bookings: final details sent, agreed, then the token paid. */
  confirm?: BookingConfirm;
  delivery?: { at: string; link?: string; note?: string };
  deliveredAt?: string;
  autoApproveAt?: string;
  autoApproved?: boolean;
  revisionsUsed?: number;
  revisionsIncluded?: number;
  revisionNote?: string;
  cancel?: { by: "brand" | "creator"; reason: string; at: string };
  closeRequest?: { by: "brand" | "creator"; reason: string; at: string };
  dispute?: { by: "brand" | "creator"; reason: string; at: string; resolution?: string; resolvedAt?: string };
  closedReason?: string;
  rating?: number;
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

export type BookingHandshake = {
  phase: "start" | "end";
  myCode: string;
  iEntered: boolean;
  theyEntered: boolean;
  attemptsLeft: number;
  /** End phase: set once the creator tapped "Shoot completed". */
  wrapAt?: string;
};

export type BookingOffer = {
  id: string;
  by: "brand" | "creator";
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

export type ContentPlan = "creator" | "brand" | "raw";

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
export type BookingTerms = {
  deliverables: BookingDeliverable[];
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
  travel: "none" | "brand" | "creator";
  travelAmount?: number;
  barterDetails?: string;
  notes?: string;
};
export type BookingConfirm = {
  terms?: BookingTerms;
  version: number;
  sentAt?: string;
  creatorAgreedAt?: string;
  changesNote?: string;
  changesAt?: string;
  paidAt?: string;
  deadlineAt?: string;
};

export type BookingMoney = {
  creatorFee: number;
  brandFee: number;
  /** GST included in the platform fee. */
  gst?: number;
  total: number;
  token: number;
  balance: number;
  commission: number;
  payout: number;
  paid: number;
  held: number;
  balanceDue: number;
  refunded: number;
  paidOut: number;
  /** Balance the brand paid the creator outside TheHype. */
  direct: number;
  /** Commission the creator owes TheHype after a direct payment. */
  commissionDue: number;
  /** 40% the brand pays when the shoot is confirmed (held until delivery). */
  shootPayment: number;
  /** Last 40%, paid when the content is approved. */
  finalPayment: number;
  /** Creator's share released at the end of the shoot. */
  tokenRelease: number;
};

export type BookingQuote = {
  creatorFee: number;
  brandFee: number;
  gst?: number;
  total: number;
  token: number;
  balance: number;
  commission: number;
  payout: number;
  brandFeeRate: number;
  commissionRate: number;
  completedTogether: number;
  tokenRate: number;
  tier: string;
};

export type ExploreFilters = {
  category: "all" | "influencer" | "ugc" | "affiliate";
  city: string;
  minFollowers: number;
  maxFollowers: number;
  availableOnly: boolean;
  niche: string;
  sort: "match" | "followers" | "price";
  savedOnly: boolean;
  /** ISO date YYYY-MM-DD used for schedule-aware discovery */
  freeOnDate?: string;
  bookingMode?: "instant" | "scheduled";
};

export type WorkItem = {
  id: string;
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

export type AppPersistedState = {
  onboardingDone: boolean;
  role: OnboardingRole;
  likedIds: number[];
  savedIds: number[];
  savedCampaignIds: string[];
  appliedCampaignIds: string[];
  bookings: Booking[];
  filters: ExploreFilters;
};