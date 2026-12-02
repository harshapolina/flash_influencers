import { nanoid } from "nanoid";
import { store } from "../db/store.js";

/** Find or create one shared thread for brand ↔ creator, used across the whole app. */
export async function ensurePairThread(input: {
  brandUserId: string;
  brandName: string;
  brandImage?: string;
  creatorId: number;
  /** Prefer this when the logged-in creator may not be linked on the profile yet. */
  creatorUserId?: string;
  campaign?: string;
  bookingId?: string;
  seedPreview?: string;
}) {
  const creator = await store.findCreator(input.creatorId);
  if (!creator) throw new Error("Creator not found");

  const creatorUserId = input.creatorUserId || creator.userId;
  if (creatorUserId && creator.userId !== creatorUserId) {
    await store.linkCreatorUser(creator.id, creatorUserId);
  }

  const campaign = input.campaign || "Direct message";
  const preview = input.seedPreview || "Say hello to start the chat";

  const brandInbox = (await store.listMessages(input.brandUserId)).find(
    (m) => m.peerCreatorId === input.creatorId && m.threadId,
  );
  if (brandInbox?.threadId) {
    if (creatorUserId) {
      const creatorInbox = await store.findMessageByThread(creatorUserId, brandInbox.threadId);
      if (!creatorInbox) {
        await store.createMessage({
          id: nanoid(),
          userId: creatorUserId,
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
      } else if (input.bookingId && !creatorInbox.bookingId) {
        await store.updateMessage(creatorInbox.id, { bookingId: input.bookingId });
      }
    }
    if (input.bookingId && brandInbox.bookingId !== input.bookingId) {
      await store.updateMessage(brandInbox.id, { bookingId: input.bookingId });
    }
    return {
      threadId: brandInbox.threadId,
      creator,
    };
  }

  if (creatorUserId) {
    const creatorInbox = (await store.listMessages(creatorUserId)).find(
      (m) =>
        (m.peerUserId === input.brandUserId || m.campaign?.includes(input.brandName)) &&
        m.threadId,
    );
    if (creatorInbox?.threadId) {
      await store.createMessage({
        id: nanoid(),
        userId: input.brandUserId,
        peerCreatorId: input.creatorId,
        peerUserId: creatorUserId,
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
    peerUserId: creatorUserId,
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

  if (creatorUserId) {
    await store.createMessage({
      id: nanoid(),
      userId: creatorUserId,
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
