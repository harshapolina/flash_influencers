import mongoose, { Schema } from "mongoose";

const UserSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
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
  },
  { versionKey: false },
);

const OtpSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, index: true },
    codeHash: { type: String, required: true },
    purpose: { type: String, enum: ["verify", "login", "reset"], default: "verify" },
    expiresAt: { type: String, required: true },
    attempts: { type: Number, default: 0 },
  },
  { versionKey: false },
);

const RefreshTokenSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, index: true },
    expiresAt: { type: String, required: true },
    revokedAt: String,
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);

const PaymentSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    bookingId: { type: String, required: true, index: true },
    brandUserId: { type: String, required: true, index: true },
    amountPaise: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    status: {
      type: String,
      enum: ["created", "pending", "paid", "failed", "refunded"],
      default: "created",
    },
    provider: { type: String, enum: ["razorpay", "dev"], default: "dev" },
    orderId: String,
    paymentId: String,
    createdAt: { type: String, required: true },
    paidAt: String,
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
    niche: String,
    followers: String,
    followersCount: Number,
    engagement: String,
    views: String,
    price: String,
    priceValue: Number,
    match: Number,
    image: String,
    available: Boolean,
    category: { type: String, enum: ["influencer", "ugc", "affiliate"] },
    tags: [String],
    availability: {
      workingDays: [Number],
      startTime: String,
      endTime: String,
      leadTime: String,
      sameDay: Boolean,
    },
    lat: Number,
    lon: Number,
    locationLabel: String,
    serviceRadiusKm: { type: Number, default: 10 },
    instantAvailable: { type: Boolean, default: true },
    lastLiveAt: String,
    location: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], default: undefined },
    },
    socialSummary: { type: Schema.Types.Mixed },
  },
  { versionKey: false },
);
CreatorSchema.index({ location: "2dsphere" });
CreatorSchema.index({ "socialSummary.ownershipVerified": 1 });
CreatorSchema.index({ followersCount: -1 });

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
    destinationLat: Number,
    destinationLon: Number,
    bookingType: { type: String, enum: ["instant", "scheduled"], default: "scheduled" },
    mode: { type: String, enum: ["instant", "schedule"], default: "schedule" },
    brief: String,
    status: {
      type: String,
      enum: [
        "pending",
        "accepted",
        "rejected",
        "on_the_way",
        "nearby",
        "arrived",
        "in_progress",
        "completed",
        "declined",
        "expired",
        "cancelled",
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
    startOtpCode: String,
    startedAt: String,
    journeyStartedAt: String,
    arrivedAt: String,
    completedAt: String,
    lastLocation: {
      lat: Number,
      lon: Number,
      at: String,
      byRole: { type: String, enum: ["brand", "creator"] },
    },
    locationTrail: [
      {
        lat: Number,
        lon: Number,
        at: String,
        byRole: { type: String, enum: ["brand", "creator"] },
      },
    ],
    locationAccuracyM: Number,
    routeDistanceMeters: Number,
    routeDurationSeconds: Number,
    routeDistanceText: String,
    routeDurationText: String,
    routePolyline: String,
    routeUpdatedAt: String,
    lastBrandNotifyAt: String,
    destinationBuilding: String,
    destinationFloor: String,
    destinationLandmark: String,
    trackingActive: Boolean,
    paymentStatus: {
      type: String,
      enum: ["unpaid", "pending", "paid", "failed", "refunded"],
      default: "unpaid",
    },
    razorpayOrderId: String,
    razorpayPaymentId: String,
    startOtpAttempts: { type: Number, default: 0 },
    expiresAt: String,
  },
  { versionKey: false },
);

const DeviceTokenSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    token: { type: String, required: true, unique: true, index: true },
    platform: { type: String, enum: ["web", "android", "ios"], default: "web" },
    updatedAt: String,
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

export const UserModel = mongoose.models.User || mongoose.model("User", UserSchema);
export const OtpModel = mongoose.models.Otp || mongoose.model("Otp", OtpSchema);
export const RefreshTokenModel =
  mongoose.models.RefreshToken || mongoose.model("RefreshToken", RefreshTokenSchema);
export const PaymentModel =
  mongoose.models.Payment || mongoose.model("Payment", PaymentSchema);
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
export const DeviceTokenModel =
  mongoose.models.DeviceToken || mongoose.model("DeviceToken", DeviceTokenSchema);

const CartSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    brandUserId: { type: String, required: true, unique: true, index: true },
    items: { type: [Schema.Types.Mixed], default: [] },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false },
);

const DeliverableSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    campaignId: { type: String, index: true },
    bookingId: { type: String, index: true },
    workItemId: { type: String, index: true },
    creatorUserId: { type: String, required: true, index: true },
    brandUserId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    url: String,
    notes: String,
    status: {
      type: String,
      enum: ["submitted", "revision_requested", "approved", "rejected"],
      default: "submitted",
    },
    revisionNotes: String,
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false },
);

const ReviewSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    bookingId: { type: String, required: true, index: true },
    fromUserId: { type: String, required: true, index: true },
    toUserId: String,
    toCreatorId: Number,
    rating: { type: Number, required: true },
    comment: String,
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);

const ReportSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    reporterUserId: { type: String, required: true, index: true },
    targetUserId: String,
    targetCreatorId: Number,
    bookingId: String,
    reason: { type: String, required: true },
    details: String,
    status: { type: String, enum: ["open", "reviewed", "closed"], default: "open" },
    createdAt: { type: String, required: true },
  },
  { versionKey: false },
);

const SocialMetricsSnapshotSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    platform: { type: String, required: true, index: true },
    providerAccountId: String,
    metrics: { type: Schema.Types.Mixed, default: {} },
    sampleSize: Number,
    updatedAt: { type: String, required: true },
  },
  { versionKey: false },
);

const SocialMediaContentSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    platform: { type: String, required: true, index: true },
    providerMediaId: String,
    mediaType: String,
    title: String,
    caption: String,
    thumbnail: String,
    permalink: String,
    publishedAt: String,
    likeCount: Number,
    commentCount: Number,
    viewCount: Number,
    reach: Number,
    updatedAt: String,
  },
  { versionKey: false },
);
SocialMediaContentSchema.index({ userId: 1, platform: 1 });

export const SocialMetricsSnapshotModel =
  mongoose.models.SocialMetricsSnapshot ||
  mongoose.model("SocialMetricsSnapshot", SocialMetricsSnapshotSchema);
export const SocialMediaContentModel =
  mongoose.models.SocialMediaContent ||
  mongoose.model("SocialMediaContent", SocialMediaContentSchema);

export const CartModel = mongoose.models.Cart || mongoose.model("Cart", CartSchema);
export const DeliverableModel =
  mongoose.models.Deliverable || mongoose.model("Deliverable", DeliverableSchema);
export const ReviewModel = mongoose.models.Review || mongoose.model("Review", ReviewSchema);
export const ReportModel = mongoose.models.Report || mongoose.model("Report", ReportSchema);

export function lean<T>(doc: any): T {
  if (!doc) return doc;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : doc;
  const { _id, __v, ...rest } = obj;
  return rest as T;
}
