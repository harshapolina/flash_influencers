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
  | "plus";

export type OnboardingRole = "brand" | "creator";

export type BrandTab = "Home" | "Explore" | "Campaigns" | "Inbox" | "Profile";
export type CreatorTab = "Home" | "Opportunities" | "Work" | "Earnings" | "Profile";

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

export type CreatorAvailability = {
  workingDays: number[];
  startTime: string;
  endTime: string;
  leadTime: string;
  sameDay: boolean;
};

export type CreatorSocialSummary = {
  ownershipVerified: boolean;
  connectionStatus?: string;
  handle?: string;
  profileUrl?: string;
  lastSyncedAt?: string;
  recentThumbnails?: string[];
  primaryPlatform?: string;
  followersCount?: number | null;
  followersLabel?: string | null;
  engagementRate?: number | null;
  engagementLabel?: string | null;
  avgViews?: number | null;
  avgViewsLabel?: string | null;
};

export type Creator = {
  id: number;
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
  /** Compatibility score when available; null means hide fabricated %. */
  match: number | null;
  matchLabel?: string | null;
  image: string;
  available: boolean;
  category: "influencer" | "ugc" | "affiliate";
  tags: string[];
  availability?: CreatorAvailability;
  operatingArea?: string;
  distanceKm?: number;
  etaMinutes?: number;
  serviceRadiusKm?: number;
  instantAvailable?: boolean;
  approxLat?: number;
  approxLon?: number;
  locationLabel?: string;
  socialVerified?: boolean;
  socialSummary?: CreatorSocialSummary | null;
};

export type BookingType = "instant" | "scheduled";

export type ScheduleCartItem = {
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
};

export type BookingLocationPoint = {
  lat: number;
  lon: number;
  at: string;
  byRole: "brand" | "creator";
};

export type BookingRoute = {
  distanceMeters: number;
  durationSeconds: number;
  distanceText: string;
  durationText: string;
  polyline: string;
  provider?: string;
  updatedAt?: string | null;
};

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
  bookingId?: string | null;
  threadId?: string | null;
  peerName?: string | null;
  peerCreatorId?: number | null;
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
  destinationLat?: number;
  destinationLon?: number;
  bookingType?: BookingType;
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
  startedAt?: string;
  journeyStartedAt?: string;
  arrivedAt?: string;
  completedAt?: string;
  /** Brand-only start PIN (auto-issued on accept). */
  startOtpCode?: string;
  startOtpExpiresAt?: string;
  lastLocation?: BookingLocationPoint;
  routeDistanceText?: string;
  routeDurationText?: string;
  routePolyline?: string;
  trackingActive?: boolean;
  destinationBuilding?: string;
  destinationFloor?: string;
  destinationLandmark?: string;
  paymentStatus?: "unpaid" | "pending" | "paid" | "failed" | "refunded";
  expiresAt?: string;
};

export type ExploreFilters = {
  category: "all" | "influencer" | "ugc" | "affiliate";
  city: string;
  minFollowers: number;
  maxFollowers: number;
  availableOnly: boolean;
  niche: string;
  sort: "match" | "followers" | "price" | "distance";
  savedOnly: boolean;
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