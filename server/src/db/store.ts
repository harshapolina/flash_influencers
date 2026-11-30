import type {
  Booking,
  Campaign,
  CartItem,
  ChatLine,
  ChatMessage,
  CreatorProfile,
  DeliverableSubmission,
  DeviceToken,
  Message,
  OtpRecord,
  PaymentRecord,
  RefreshTokenRecord,
  ReportRecord,
  ReviewRecord,
  ScheduleCart,
  Transaction,
  User,
  UserPrefs,
  WorkItem,
} from "./types.js";
import {
  BookingModel,
  CampaignModel,
  CartModel,
  ChatLineModel,
  ChatMessageModel,
  CreatorModel,
  DeliverableModel,
  DeviceTokenModel,
  lean,
  MessageModel,
  OtpModel,
  PaymentModel,
  PrefsModel,
  RefreshTokenModel,
  ReportModel,
  ReviewModel,
  SocialMediaContentModel,
  SocialMetricsSnapshotModel,
  TransactionModel,
  UserModel,
  WorkItemModel,
} from "./models.js";

const emptyPrefs = (userId: string): UserPrefs => ({
  userId,
  likedCreatorIds: [],
  savedCreatorIds: [],
  savedCampaignIds: [],
  appliedCampaignIds: [],
});

export const store = {
  async findUserByEmail(email: string) {
    return lean<User | null>(await UserModel.findOne({ email }).lean());
  },

  async findUserByGoogleId(googleId: string) {
    return lean<User | null>(await UserModel.findOne({ googleId }).lean());
  },

  async findUserById(id: string) {
    return lean<User | null>(await UserModel.findOne({ id }).lean());
  },

  async createUser(user: User) {
    await UserModel.create(user);
    return user;
  },

  async updateUser(id: string, patch: Partial<User>) {
    const doc = await UserModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean();
    return lean<User | null>(doc);
  },

  async upsertOtp(record: OtpRecord) {
    await OtpModel.findOneAndUpdate({ email: record.email }, record, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true,
    });
  },

  async findOtp(email: string) {
    return lean<OtpRecord | null>(await OtpModel.findOne({ email }).lean());
  },

  async incrementOtpAttempts(email: string) {
    await OtpModel.updateOne({ email }, { $inc: { attempts: 1 } });
  },

  async deleteOtp(email: string) {
    await OtpModel.deleteOne({ email });
  },

  async deleteUser(id: string) {
    await Promise.all([
      UserModel.deleteOne({ id }),
      PrefsModel.deleteOne({ userId: id }),
      RefreshTokenModel.deleteMany({ userId: id }),
      DeviceTokenModel.deleteMany({ userId: id }),
    ]);
  },

  async createRefreshToken(record: RefreshTokenRecord) {
    await RefreshTokenModel.create(record);
    return record;
  },

  async findRefreshTokenByHash(tokenHash: string) {
    return lean<RefreshTokenRecord | null>(
      await RefreshTokenModel.findOne({ tokenHash, revokedAt: { $exists: false } }).lean(),
    );
  },

  /** Atomically consume a refresh token so it cannot be reused. */
  async consumeRefreshToken(tokenHash: string) {
    const now = new Date().toISOString();
    const doc = await RefreshTokenModel.findOneAndUpdate(
      {
        tokenHash,
        revokedAt: { $exists: false },
        expiresAt: { $gt: now },
      },
      { $set: { revokedAt: now } },
      { new: false },
    ).lean();
    return lean<RefreshTokenRecord | null>(doc);
  },

  async revokeRefreshToken(tokenHash: string) {
    await RefreshTokenModel.updateOne(
      { tokenHash },
      { $set: { revokedAt: new Date().toISOString() } },
    );
  },

  async acceptBookingIfPending(id: string, patch: Partial<Booking>) {
    const doc = await BookingModel.findOneAndUpdate(
      { id, status: "pending" },
      { $set: { ...patch, status: "accepted" } },
      { new: true },
    ).lean();
    return lean<Booking | null>(doc);
  },

  async expireStalePendingBookings() {
    const now = new Date().toISOString();
    const result = await BookingModel.updateMany(
      {
        status: "pending",
        expiresAt: { $exists: true, $lte: now },
      },
      { $set: { status: "expired" } },
    );
    return result.modifiedCount || 0;
  },

  async incrementStartOtpAttempts(id: string, max: number) {
    const doc = await BookingModel.findOneAndUpdate(
      {
        id,
        $expr: { $lt: [{ $ifNull: ["$startOtpAttempts", 0] }, max] },
      },
      { $inc: { startOtpAttempts: 1 } },
      { new: true },
    ).lean();
    return lean<Booking | null>(doc);
  },

  async revokeAllRefreshTokens(userId: string) {
    await RefreshTokenModel.updateMany(
      { userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date().toISOString() } },
    );
  },

  async createPayment(payment: PaymentRecord) {
    await PaymentModel.create(payment);
    return payment;
  },

  async findPaymentByBooking(bookingId: string) {
    return lean<PaymentRecord | null>(
      await PaymentModel.findOne({ bookingId }).sort({ createdAt: -1 }).lean(),
    );
  },

  async findPaymentByOrderId(orderId: string) {
    return lean<PaymentRecord | null>(
      await PaymentModel.findOne({ orderId }).sort({ createdAt: -1 }).lean(),
    );
  },

  async findBookingByRazorpayOrder(orderId: string) {
    return lean<Booking | null>(await BookingModel.findOne({ razorpayOrderId: orderId }).lean());
  },

  async updatePayment(id: string, patch: Partial<PaymentRecord>) {
    const doc = await PaymentModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean();
    return lean<PaymentRecord | null>(doc);
  },

  async findCreatorsNear(opts: {
    lon: number;
    lat: number;
    radiusKm: number;
    limit?: number;
  }) {
    const meters = Math.max(100, opts.radiusKm * 1000);
    const docs = await CreatorModel.find({
      location: {
        $near: {
          $geometry: { type: "Point", coordinates: [opts.lon, opts.lat] },
          $maxDistance: meters,
        },
      },
    })
      .limit(opts.limit ?? 100)
      .lean();
    return docs.map((d) => lean<CreatorProfile>(d));
  },

  async listCreators() {
    return (await CreatorModel.find().lean()).map((c) => lean<CreatorProfile>(c));
  },

  async findCreator(id: number) {
    return lean<CreatorProfile | null>(await CreatorModel.findOne({ id }).lean());
  },

  async findCreatorByUserId(userId: string) {
    return lean<CreatorProfile | null>(await CreatorModel.findOne({ userId }).lean());
  },

  async linkCreatorUser(creatorId: number, userId: string) {
    const doc = await CreatorModel.findOneAndUpdate(
      { id: creatorId },
      { $set: { userId } },
      { new: true },
    ).lean();
    return lean<CreatorProfile | null>(doc);
  },

  async upsertCreatorProfile(creator: CreatorProfile) {
    const doc = await CreatorModel.findOneAndUpdate(
      { id: creator.id },
      { $set: creator },
      { upsert: true, new: true },
    ).lean();
    return lean<CreatorProfile>(doc);
  },

  async patchCreator(id: number, patch: Partial<CreatorProfile>) {
    const doc = await CreatorModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean();
    return lean<CreatorProfile | null>(doc);
  },

  async listPaidPaymentsForBrand(brandUserId: string) {
    return (
      (await PaymentModel.find({ brandUserId, status: "paid" }).lean()).map((p) =>
        lean<PaymentRecord>(p),
      ) || []
    );
  },

  async upsertSocialMetricsSnapshot(record: {
    id: string;
    userId: string;
    platform: string;
    providerAccountId?: string;
    metrics: Record<string, unknown>;
    sampleSize: number;
    updatedAt: string;
  }) {
    await SocialMetricsSnapshotModel.findOneAndUpdate(
      { id: record.id },
      { $set: record },
      { upsert: true },
    );
    return record;
  },

  async replaceSocialMediaContent(
    userId: string,
    platform: string,
    items: Array<Record<string, unknown>>,
  ) {
    await SocialMediaContentModel.deleteMany({ userId, platform });
    if (items.length) await SocialMediaContentModel.insertMany(items);
  },

  async listSocialMediaContent(userId: string, platform?: string) {
    const q: Record<string, unknown> = { userId };
    if (platform) q.platform = platform;
    return (await SocialMediaContentModel.find(q).sort({ publishedAt: -1 }).limit(24).lean()).map(
      (d) => lean(d),
    );
  },

  async updateCreatorLocation(
    userId: string,
    patch: {
      lat: number;
      lon: number;
      locationLabel?: string;
      serviceRadiusKm?: number;
      instantAvailable?: boolean;
      available?: boolean;
    },
  ) {
    const existing = await this.findCreatorByUserId(userId);
    if (!existing) return null;
    const set: Record<string, unknown> = {
      lat: patch.lat,
      lon: patch.lon,
      location: { type: "Point", coordinates: [patch.lon, patch.lat] },
      lastLiveAt: new Date().toISOString(),
    };
    if (patch.locationLabel != null) set.locationLabel = patch.locationLabel;
    if (typeof patch.serviceRadiusKm === "number") set.serviceRadiusKm = patch.serviceRadiusKm;
    if (typeof patch.instantAvailable === "boolean") set.instantAvailable = patch.instantAvailable;
    if (typeof patch.available === "boolean") set.available = patch.available;
    const cityFromLabel = patch.locationLabel?.split(",")[0]?.trim();
    if (cityFromLabel) set.city = cityFromLabel;
    const doc = await CreatorModel.findOneAndUpdate(
      { id: existing.id },
      { $set: set },
      { new: true },
    ).lean();
    return lean<CreatorProfile | null>(doc);
  },

  async updateCreatorAvailability(
    userId: string,
    patch: {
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
    },
  ) {
    const existing = await this.findCreatorByUserId(userId);
    if (!existing) return null;
    const availability = {
      workingDays: patch.workingDays ?? existing.availability?.workingDays ?? [1, 2, 3, 4, 5],
      startTime: patch.startTime ?? existing.availability?.startTime ?? "09:00",
      endTime: patch.endTime ?? existing.availability?.endTime ?? "18:00",
      leadTime: patch.leadTime ?? existing.availability?.leadTime ?? "3 days",
      sameDay:
        typeof patch.sameDay === "boolean"
          ? patch.sameDay
          : (existing.availability?.sameDay ?? false),
    };
    const available =
      typeof patch.available === "boolean" ? patch.available : existing.available;
    const set: Record<string, unknown> = { available, availability };
    if (typeof patch.instantAvailable === "boolean") set.instantAvailable = patch.instantAvailable;
    if (typeof patch.serviceRadiusKm === "number") set.serviceRadiusKm = patch.serviceRadiusKm;
    if (typeof patch.lat === "number" && typeof patch.lon === "number") {
      set.lat = patch.lat;
      set.lon = patch.lon;
      set.location = { type: "Point", coordinates: [patch.lon, patch.lat] };
      set.lastLiveAt = new Date().toISOString();
    }
    if (patch.locationLabel) set.locationLabel = patch.locationLabel;
    const doc = await CreatorModel.findOneAndUpdate(
      { id: existing.id },
      { $set: set },
      { new: true },
    ).lean();
    return lean<CreatorProfile | null>(doc);
  },

  async nextCreatorId() {
    const last = await CreatorModel.findOne().sort({ id: -1 }).lean();
    return (last?.id || 100) + 1;
  },

  async listCampaigns() {
    return (await CampaignModel.find().lean()).map((c) => lean<Campaign>(c));
  },

  async findCampaign(id: string) {
    return lean<Campaign | null>(await CampaignModel.findOne({ id }).lean());
  },

  async createCampaign(campaign: Campaign) {
    await CampaignModel.create(campaign);
    return campaign;
  },

  async updateCampaign(id: string, patch: Partial<Campaign>) {
    const doc = await CampaignModel.findOneAndUpdate(
      { id },
      { $set: patch },
      { new: true },
    ).lean();
    return lean<Campaign | null>(doc);
  },

  async listBookings(filter: { brandUserId?: string; creatorId?: number } = {}) {
    const query: Record<string, unknown> = {};
    if (filter.brandUserId) query.brandUserId = filter.brandUserId;
    if (typeof filter.creatorId === "number") query.creatorId = filter.creatorId;
    return (await BookingModel.find(query).sort({ createdAt: -1 }).lean()).map((b) =>
      lean<Booking>(b),
    );
  },

  async listBookingsForCreator(creatorUserId: string, creatorId?: number) {
    const filter =
      creatorId != null
        ? { $or: [{ creatorUserId }, { creatorId }] }
        : { creatorUserId };
    return (await BookingModel.find(filter).sort({ createdAt: -1 }).lean()).map((b) =>
      lean<Booking>(b),
    );
  },

  async findBooking(id: string) {
    return lean<Booking | null>(await BookingModel.findOne({ id }).lean());
  },

  async createBooking(booking: Booking) {
    await BookingModel.create(booking);
    return booking;
  },

  async updateBooking(id: string, patch: Partial<Booking>) {
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) $unset[key] = 1;
      else $set[key] = value;
    }
    const update: Record<string, unknown> = {};
    if (Object.keys($set).length) update.$set = $set;
    if (Object.keys($unset).length) update.$unset = $unset;
    const doc = await BookingModel.findOneAndUpdate({ id }, update, { new: true }).lean();
    return lean<Booking | null>(doc);
  },

  async listMessages(userId: string) {
    return (
      await MessageModel.find({ userId: { $in: [userId, "system"] } })
        .sort({ _id: -1 })
        .lean()
    ).map((m) => lean<Message>(m));
  },

  async findMessageByThread(userId: string, threadId: string) {
    return lean<Message | null>(
      await MessageModel.findOne({ userId, threadId }).lean(),
    );
  },

  async listChatLines(threadKey: string) {
    return (await ChatLineModel.find({ threadKey }).sort({ createdAt: 1 }).lean()).map((line) =>
      lean<ChatLine>(line),
    );
  },

  async createChatLine(line: ChatLine) {
    await ChatLineModel.create(line);
    return line;
  },

  async createMessage(message: Message) {
    await MessageModel.create(message);
    return message;
  },

  async updateMessage(id: string, patch: Partial<Message>) {
    const doc = await MessageModel.findOneAndUpdate(
      { id },
      { $set: patch },
      { new: true },
    ).lean();
    return lean<Message | null>(doc);
  },

  async listChatMessages(threadId: string) {
    return (
      await ChatMessageModel.find({ threadId }).sort({ createdAt: 1 }).lean()
    ).map((m) => lean<ChatMessage>(m));
  },

  async createChatMessage(message: ChatMessage) {
    await ChatMessageModel.create(message);
    return message;
  },

  async upsertInboxPreview(input: {
    userId: string;
    peerCreatorId: number;
    preview: string;
    campaign?: string;
    unread?: number;
    category?: "campaigns" | "general";
  }) {
    const existing = (await MessageModel.findOne({
      userId: input.userId,
      peerCreatorId: input.peerCreatorId,
    })
      .sort({ _id: -1 })
      .lean()) as Message | null;
    if (existing) {
      await MessageModel.updateOne(
        { id: existing.id },
        {
          $set: {
            preview: input.preview,
            time: "now",
            unread: input.unread ?? existing.unread,
            campaign: input.campaign || existing.campaign,
          },
        },
      );
      return;
    }
    await MessageModel.create({
      id: `msg-${Date.now()}`,
      userId: input.userId,
      peerCreatorId: input.peerCreatorId,
      preview: input.preview,
      campaign: input.campaign || "Direct message",
      time: "now",
      unread: input.unread ?? 0,
      category: input.category || "general",
    });
  },

  async markMessageRead(id: string, userId: string) {
    await MessageModel.updateOne(
      { id, userId: { $in: [userId, "system"] } },
      { $set: { userId, unread: 0 } },
    );
  },

  async claimSystemMessages(userId: string) {
    await MessageModel.updateMany({ userId: "system" }, { $set: { userId } });
  },

  async listWorkItems(creatorUserId: string) {
    return (await WorkItemModel.find({ creatorUserId }).lean()).map((w) => lean<WorkItem>(w));
  },

  async findWorkItem(id: string) {
    return lean<WorkItem | null>(await WorkItemModel.findOne({ id }).lean());
  },

  async findWorkByBooking(bookingId: string) {
    return lean<WorkItem | null>(await WorkItemModel.findOne({ bookingId }).lean());
  },

  async createWorkItem(item: WorkItem) {
    await WorkItemModel.create(item);
    return item;
  },

  async updateWorkItem(id: string, patch: Partial<WorkItem>) {
    const doc = await WorkItemModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean();
    return lean<WorkItem | null>(doc);
  },

  async hasWorkItem(creatorUserId: string, campaignId: string) {
    return Boolean(await WorkItemModel.exists({ creatorUserId, campaignId }));
  },

  async claimSystemWork(userId: string) {
    await WorkItemModel.updateMany({ creatorUserId: "system" }, { $set: { creatorUserId: userId } });
  },

  async listTransactions(creatorUserId: string) {
    return (
      await TransactionModel.find({ creatorUserId })
        .sort({ createdAt: -1 })
        .lean()
    ).map((t) => lean<Transaction>(t));
  },

  async createTransaction(tx: Transaction) {
    await TransactionModel.create(tx);
    return tx;
  },

  async claimSystemTransactions(userId: string) {
    await TransactionModel.updateMany(
      { creatorUserId: "system" },
      { $set: { creatorUserId: userId } },
    );
  },

  async getPrefs(userId: string) {
    const prefs = lean<UserPrefs | null>(await PrefsModel.findOne({ userId }).lean());
    return prefs ?? emptyPrefs(userId);
  },

  async ensurePrefs(userId: string, seed?: Partial<UserPrefs>) {
    const existing = await PrefsModel.findOne({ userId }).lean();
    if (existing) return lean<UserPrefs>(existing);
    const prefs = { ...emptyPrefs(userId), ...seed, userId };
    await PrefsModel.create(prefs);
    return prefs;
  },

  async updatePrefs(userId: string, patch: Partial<UserPrefs>) {
    await this.ensurePrefs(userId);
    const prefs = await PrefsModel.findOneAndUpdate(
      { userId },
      { $set: patch },
      { new: true },
    ).lean();
    return lean<UserPrefs>(prefs ?? (await this.ensurePrefs(userId)));
  },

  async toggleArrayId(userId: string, field: keyof UserPrefs, id: string | number) {
    const prefs = await this.ensurePrefs(userId);
    const current = (prefs[field] as Array<string | number>) || [];
    const next = current.includes(id as never)
      ? current.filter((x) => x !== id)
      : [...current, id];
    return this.updatePrefs(userId, { [field]: next } as Partial<UserPrefs>);
  },

  async countCreators() {
    return CreatorModel.countDocuments();
  },

  async seedIfEmpty(data: {
    creators: CreatorProfile[];
    campaigns: Campaign[];
    messages: Message[];
    workItems: WorkItem[];
    transactions: Transaction[];
  }) {
    const count = await CreatorModel.countDocuments();
    if (count > 0) return false;

    if (data.creators.length) await CreatorModel.insertMany(data.creators);
    if (data.campaigns.length) await CampaignModel.insertMany(data.campaigns);
    if (data.messages.length) await MessageModel.insertMany(data.messages);
    if (data.workItems.length) await WorkItemModel.insertMany(data.workItems);
    if (data.transactions.length) await TransactionModel.insertMany(data.transactions);
    return true;
  },

  async syncCreatorAvailability(creators: CreatorProfile[]) {
    let updated = 0;
    for (const creator of creators) {
      if (!creator.availability) continue;
      const result = await CreatorModel.updateOne(
        {
          id: creator.id,
          $or: [{ availability: { $exists: false } }, { availability: null }],
        },
        { $set: { availability: creator.availability } },
      );
      updated += result.modifiedCount || 0;
    }
    return updated;
  },

  async replaceSeed(data: {
    creators: CreatorProfile[];
    campaigns: Campaign[];
    messages: Message[];
    workItems: WorkItem[];
    transactions: Transaction[];
  }) {
    await Promise.all([
      CreatorModel.deleteMany({}),
      CampaignModel.deleteMany({}),
      MessageModel.deleteMany({}),
      WorkItemModel.deleteMany({}),
      TransactionModel.deleteMany({}),
    ]);
    if (data.creators.length) await CreatorModel.insertMany(data.creators);
    if (data.campaigns.length) await CampaignModel.insertMany(data.campaigns);
    if (data.messages.length) await MessageModel.insertMany(data.messages);
    if (data.workItems.length) await WorkItemModel.insertMany(data.workItems);
    if (data.transactions.length) await TransactionModel.insertMany(data.transactions);
  },

  async upsertDeviceToken(record: DeviceToken) {
    const existing = await DeviceTokenModel.findOne({ token: record.token }).lean();
    if (existing) {
      await DeviceTokenModel.updateOne(
        { token: record.token },
        {
          $set: {
            userId: record.userId,
            platform: record.platform,
            updatedAt: record.updatedAt,
          },
        },
      );
      return lean<DeviceToken>(
        await DeviceTokenModel.findOne({ token: record.token }).lean(),
      ) as DeviceToken;
    }
    await DeviceTokenModel.create(record);
    return record;
  },

  async listDeviceTokens(userId: string) {
    return lean<DeviceToken[]>(await DeviceTokenModel.find({ userId }).lean()) || [];
  },

  async getCart(brandUserId: string): Promise<ScheduleCart> {
    const existing = lean<ScheduleCart | null>(
      await CartModel.findOne({ brandUserId }).lean(),
    );
    if (existing) return existing;
    const cart: ScheduleCart = {
      id: `cart-${brandUserId}`,
      brandUserId,
      items: [],
      updatedAt: new Date().toISOString(),
    };
    await CartModel.create(cart);
    return cart;
  },

  async setCartItems(brandUserId: string, items: CartItem[]) {
    const updatedAt = new Date().toISOString();
    const doc = await CartModel.findOneAndUpdate(
      { brandUserId },
      {
        $set: { items, updatedAt },
        $setOnInsert: { id: `cart-${brandUserId}`, brandUserId },
      },
      { new: true, upsert: true },
    ).lean();
    return lean<ScheduleCart>(doc);
  },

  async createDeliverable(record: DeliverableSubmission) {
    await DeliverableModel.create(record);
    return record;
  },

  async findDeliverable(id: string) {
    return lean<DeliverableSubmission | null>(await DeliverableModel.findOne({ id }).lean());
  },

  async listDeliverables(filter: {
    brandUserId?: string;
    creatorUserId?: string;
    campaignId?: string;
    bookingId?: string;
  }) {
    const q: Record<string, unknown> = {};
    if (filter.brandUserId) q.brandUserId = filter.brandUserId;
    if (filter.creatorUserId) q.creatorUserId = filter.creatorUserId;
    if (filter.campaignId) q.campaignId = filter.campaignId;
    if (filter.bookingId) q.bookingId = filter.bookingId;
    return (await DeliverableModel.find(q).sort({ createdAt: -1 }).lean()).map((d) =>
      lean<DeliverableSubmission>(d),
    );
  },

  async updateDeliverable(id: string, patch: Partial<DeliverableSubmission>) {
    const doc = await DeliverableModel.findOneAndUpdate(
      { id },
      { $set: { ...patch, updatedAt: new Date().toISOString() } },
      { new: true },
    ).lean();
    return lean<DeliverableSubmission | null>(doc);
  },

  async createReview(record: ReviewRecord) {
    await ReviewModel.create(record);
    return record;
  },

  async findReviewByBooking(bookingId: string, fromUserId: string) {
    return lean<ReviewRecord | null>(
      await ReviewModel.findOne({ bookingId, fromUserId }).lean(),
    );
  },

  async listReviewsForCreator(creatorId: number) {
    return (await ReviewModel.find({ toCreatorId: creatorId }).sort({ createdAt: -1 }).lean()).map(
      (r) => lean<ReviewRecord>(r),
    );
  },

  async createReport(record: ReportRecord) {
    await ReportModel.create(record);
    return record;
  },
};
