import mongoose, { Schema } from "mongoose";

const UserSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    // Empty until onboarding asks for it (code sign-up creates the account first).
    name: { type: String, default: "" },
    email: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true, default: "" },
    googleId: { type: String, index: true, sparse: true },
    avatarUrl: String,
    authProvider: { type: String, enum: ["password", "google", "apple"], default: "password" },
    role: { type: String, enum: ["brand", "creator"], required: true },
    emailVerified: { type: Boolean, default: false },
    onboardingDone: { type: Boolean, default: false },
    onboardingStep: { type: Number, default: 0 },
    onboardingPhase: { type: String, enum: ["common", "role"], default: "common" },
    profile: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
    applicationStatus: {
      type: String,
      enum: [
        "draft",
        "submitted",
        "pending_review",
        "under_review",
        "info_required",
        "waitlisted",
        "approved",
        "rejected",
        "withdrawn",
      ],
    },
    accountStatus: {
      type: String,
      enum: ["restricted", "active", "suspended", "blocked", "deactivated", "deletion_pending", "deleted"],
    },
    tokenVersion: { type: Number, default: 0 },
    phone: String,
    phoneVerified: { type: Boolean, default: false },
    identityVerified: { type: Boolean, default: false },
    city: String,
    cityKey: String,
    lastActiveAt: String,
    requirementsMet: { type: Boolean, default: false },
    /** Kept marketplace access at the access-control cut-over (see migrateAccess --grandfather). */
    grandfathered: { type: Boolean, default: false },
  },
  { versionKey: false },
);
UserSchema.index({ role: 1, applicationStatus: 1 });
UserSchema.index({ role: 1, accountStatus: 1 });
UserSchema.index({ createdAt: -1 });
UserSchema.index({ cityKey: 1, role: 1 });
UserSchema.index({ lastActiveAt: -1 });
UserSchema.index({ name: "text", email: "text" });

const OtpSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, index: true },
    codeHash: { type: String, required: true },
    purpose: { type: String, enum: ["verify", "login"], default: "verify" },
    expiresAt: { type: String, required: true },
    attempts: { type: Number, default: 0 },
  },
  { versionKey: false },
);

const CreatorSchema = new Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    userId: { type: String, index: true },
    name: String,
    handle: String,
    city: String,
    lat: Number,
    lon: Number,
    /** When lat/lon were last reported by the creator's device (ISO). */
    locationUpdatedAt: String,
    locationAccuracy: Number,
    niche: String,
    followers: String,
    followersCount: Number,
    engagement: String,
    views: String,
    price: String,
    priceValue: Number,
    minPrice: Number,
    storyPrice: Number,
    ugcPrice: Number,
    match: Number,
    image: String,
    avatar: String,
    coverImages: [String],
    available: Boolean,
    category: { type: String, enum: ["influencer", "ugc", "affiliate"] },
    tags: [String],
    gender: String,
    languages: { type: [String], default: undefined },
    audienceCities: { type: [String], default: undefined },
    availability: {
      workingDays: [Number],
      startTime: String,
      endTime: String,
      leadTime: String,
      sameDay: Boolean,
      dayOverrides: { type: Schema.Types.Mixed, default: {} },
      personalBlocks: [
        {
          id: String,
          date: String,
          title: String,
          time: String,
        },
      ],
      googleCalendar: {
        connected: Boolean,
        email: String,
        connectedAt: String,
        lastSyncedAt: String,
        busyDates: [String],
      },
    },
  },
  { versionKey: false },
);

const CampaignSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    ownerUserId: String,
    title: String,
    brand: String,
    pay: String,
    type: String,
    color: String,
    icon: String,
    tags: [String],
    applyBy: String,
    match: Number,
    status: { type: String, enum: ["active", "applications", "completed"] },
    progress: Number,
    creatorsConfirmed: String,
    due: String,
    deliverables: String,
    needsAttention: String,
    bookingId: String,
    bookingMode: { type: String, enum: ["instant", "schedule"] },
    location: String,
    brief: String,
    source: { type: String, enum: ["seed", "booking"], default: "seed" },
  },
  { versionKey: false },
);

const BookingSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    brandUserId: { type: String, index: true },
    brandName: String,
    creatorId: { type: Number, index: true },
    creatorUserId: { type: String, index: true },
    deliverable: String,
    price: Number,
    date: String,
    time: String,
    location: String,
    bookingType: { type: String, enum: ["instant", "scheduled"], default: "scheduled" },
    mode: { type: String, enum: ["instant", "schedule"], default: "schedule" },
    brief: String,
    status: {
      type: String,
      enum: [
        "pending",
        "accepted",
        "rejected",
        "in_progress",
        "delivered",
        "completed",
        "declined",
        "expired",
        "cancelled",
        "disputed",
        "refunded",
        "filled",
      ],
      default: "pending",
    },
    creatorName: String,
    campaignId: String,
    workItemId: String,
    threadId: String,
    createdAt: String,
    startOtpHash: String,
    startOtpExpiresAt: String,
    otpAttempts: Number,
    startedAt: String,
    completedAt: String,
    // payment protection
    listPrice: Number,
    minPrice: Number,
    creatorFee: Number,
    brandFeeRate: Number,
    commissionRate: Number,
    offers: { type: [Schema.Types.Mixed], default: undefined },
    payments: { type: [Schema.Types.Mixed], default: undefined },
    expiresAt: String,
    acceptedAt: String,
    geo: { type: Schema.Types.Mixed, default: undefined },
    checkIn: { type: Schema.Types.Mixed, default: undefined },
    delivery: { type: Schema.Types.Mixed, default: undefined },
    deliveredAt: String,
    autoApproveAt: String,
    autoApproved: Boolean,
    revisionsUsed: Number,
    revisionsIncluded: Number,
    revisionNote: String,
    lastRevisionAt: String,
    cancel: { type: Schema.Types.Mixed, default: undefined },
    closeRequest: { type: Schema.Types.Mixed, default: undefined },
    dispute: { type: Schema.Types.Mixed, default: undefined },
    statusBeforeDispute: String,
    closedReason: String,
    rating: Number,
    handshake: { type: Schema.Types.Mixed, default: undefined },
    locationArea: String,
    groupId: { type: String, index: true },
    groupSize: Number,
    filledBy: String,
    journey: { type: Schema.Types.Mixed, default: undefined },
    balanceMode: String,
    contentPlan: String,
    durationMins: Number,
    shotAt: String,
    wrappedAt: String,
    contentDueAt: String,
    dueReminderSentAt: String,
    dueExtensions: Number,
    deliverables: { type: [Schema.Types.Mixed], default: undefined },
    paymentType: String,
    barterDetails: String,
    references: { type: [Schema.Types.Mixed], default: undefined },
    confirm: { type: Schema.Types.Mixed, default: undefined },
  },
  { versionKey: false },
);

const MessageSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, index: true },
    peerUserId: String,
    peerCreatorId: Number,
    peerName: String,
    peerImage: String,
    preview: String,
    campaign: String,
    time: String,
    unread: Number,
    category: { type: String, enum: ["campaigns", "general"] },
    threadId: { type: String, index: true },
    bookingId: String,
  },
  { versionKey: false },
);

const ChatMessageSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    threadId: { type: String, required: true, index: true },
    senderUserId: { type: String, required: true, index: true },
    text: { type: String, required: true },
    createdAt: { type: String, required: true },
    kind: String,
    meta: { type: Schema.Types.Mixed, default: undefined },
  },
  { versionKey: false },
);

const WorkItemSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    creatorUserId: { type: String, index: true },
    brand: String,
    title: String,
    status: String,
    progress: Number,
    color: String,
    due: String,
    bucket: { type: String, enum: ["active", "applications", "completed"] },
    campaignId: String,
    bookingId: { type: String, index: true },
    brandUserId: String,
    mode: { type: String, enum: ["instant", "schedule"] },
    needsAccept: Boolean,
    threadId: String,
    pay: String,
    location: String,
    brief: String,
  },
  { versionKey: false },
);

const TransactionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    creatorUserId: { type: String, index: true },
    name: String,
    desc: String,
    amount: String,
    status: String,
    createdAt: String,
    brand: String,
    client: String,
    business: String,
    campaignId: { type: String, index: true },
  },
  { versionKey: false },
);

const PrefsSchema = new Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    likedCreatorIds: { type: [Number], default: [] },
    savedCreatorIds: { type: [Number], default: [] },
    savedCampaignIds: { type: [String], default: [] },
    appliedCampaignIds: { type: [String], default: [] },
  },
  { versionKey: false },
);

const ChatLineSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    threadKey: { type: String, required: true, index: true },
    senderUserId: { type: String, required: true, index: true },
    peerCreatorId: { type: Number, required: true, index: true },
    text: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);

const NotificationSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, index: true },
    kind: String,
    title: String,
    body: String,
    bookingId: String,
    threadId: String,
    createdAt: { type: String, index: true },
    readAt: String,
    dedupeKey: { type: String, unique: true, sparse: true },
  },
  { versionKey: false },
);

const PushSubscriptionSchema = new Schema(
  {
    userId: { type: String, index: true },
    endpoint: { type: String, required: true, unique: true },
    p256dh: String,
    auth: String,
    createdAt: String,
  },
  { versionKey: false },
);

/** Small key/value settings the server generates once (e.g. Web Push keys). */
const AppSettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    value: Schema.Types.Mixed,
  },
  { versionKey: false },
);

export const UserModel = mongoose.models.User || mongoose.model("User", UserSchema);
export const OtpModel = mongoose.models.Otp || mongoose.model("Otp", OtpSchema);
// Nearby search reads only creators inside the brand's area (lat/lon bounding box).
CreatorSchema.index({ lat: 1, lon: 1 });

export const CreatorModel = mongoose.models.Creator || mongoose.model("Creator", CreatorSchema);
export const CampaignModel =
  mongoose.models.Campaign || mongoose.model("Campaign", CampaignSchema);
export const BookingModel = mongoose.models.Booking || mongoose.model("Booking", BookingSchema);
export const MessageModel = mongoose.models.Message || mongoose.model("Message", MessageSchema);
export const ChatMessageModel =
  mongoose.models.ChatMessage || mongoose.model("ChatMessage", ChatMessageSchema);
export const WorkItemModel =
  mongoose.models.WorkItem || mongoose.model("WorkItem", WorkItemSchema);
export const TransactionModel =
  mongoose.models.Transaction || mongoose.model("Transaction", TransactionSchema);
export const PrefsModel = mongoose.models.Prefs || mongoose.model("Prefs", PrefsSchema);
export const ChatLineModel =
  mongoose.models.ChatLine || mongoose.model("ChatLine", ChatLineSchema);

export const NotificationModel =
  mongoose.models.Notification || mongoose.model("Notification", NotificationSchema);
export const PushSubscriptionModel =
  mongoose.models.PushSubscription || mongoose.model("PushSubscription", PushSubscriptionSchema);
export const AppSettingModel =
  mongoose.models.AppSetting || mongoose.model("AppSetting", AppSettingSchema);

export function lean<T>(doc: any): T {
  if (!doc) return doc;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : doc;
  const { _id, __v, ...rest } = obj;
  return rest as T;
}
