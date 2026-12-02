import { nanoid } from "nanoid";
import { store } from "../db/store.js";

/** Find or create one shared thread for brand ↔ creator, used across the whole app. */
export async function ensurePairThread(input: {
  brandUserId: string;
  brandName: string;
  brandImage?: string;
  creatorId: number;
  campaign?: string;
  bookingId?: string;
  seedPreview?: string;
}) {
  const creator = await store.findCreator(input.creatorId);
  if (!creator) throw new Error("Creator not found");

  const campaign = input.campaign || "Direct message";
  const preview = input.seedPreview || "Say hello to start the chat";

  const brandInbox = (await store.listMessages(input.brandUserId)).find(
    (m) => m.peerCreatorId === input.creatorId && m.threadId,
  );
  if (brandInbox?.threadId) {
    if (creator.userId) {
      const creatorInbox = await store.findMessageByThread(creator.userId, brandInbox.threadId);
      if (!creatorInbox) {
        await store.createMessage({
          id: nanoid(),
          userId: creator.userId,
          peerCreatorId: input.creatorId,
          peerUserId: input.brandUserId,
          peerName: input.brandName,
          peerImage: input.brandImage || "",
          preview: brandInbox.preview || preview,
          campaign: brandInbox.campaign || campaign,
          time: "now",
          unread: 0,
          category: brandInbox.category || "campaigns",
          threadId: brandInbox.threadId,
          bookingId: input.bookingId || brandInbox.bookingId,
        });
      }
    }
    return {
      threadId: brandInbox.threadId,
      creator,
    };
  }

  if (creator.userId) {
    const creatorInbox = (await store.listMessages(creator.userId)).find(
      (m) =>
        (m.peerUserId === input.brandUserId || m.campaign?.includes(input.brandName)) &&
        m.threadId,
    );
    if (creatorInbox?.threadId) {
      await store.createMessage({
        id: nanoid(),
        userId: input.brandUserId,
        peerCreatorId: input.creatorId,
        peerUserId: creator.userId,
        peerName: creator.name,
        peerImage: creator.image || "",
        preview: creatorInbox.preview || preview,
        campaign: creatorInbox.campaign || campaign,
        time: "now",
        unread: 0,
        category: creatorInbox.category || "campaigns",
        threadId: creatorInbox.threadId,
        bookingId: input.bookingId || creatorInbox.bookingId,
      });
      return { threadId: creatorInbox.threadId, creator };
    }
  }

  const threadId = nanoid();
  await store.createMessage({
    id: nanoid(),
    userId: input.brandUserId,
    peerCreatorId: input.creatorId,
    peerUserId: creator.userId,
    peerName: creator.name,
    peerImage: creator.image || "",
    preview,
    campaign,
    time: "now",
    unread: 0,
    category: "campaigns",
    threadId,
    bookingId: input.bookingId,
  });

  if (creator.userId) {
    await store.createMessage({
      id: nanoid(),
      userId: creator.userId,
      peerCreatorId: input.creatorId,
      peerUserId: input.brandUserId,
      peerName: input.brandName,
      peerImage: input.brandImage || "",
      preview,
      campaign,
      time: "now",
      unread: 0,
      category: "campaigns",
      threadId,
      bookingId: input.bookingId,
    });
  }

  return { threadId, creator };
}
