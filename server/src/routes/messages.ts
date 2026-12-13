import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { store } from "../db/store.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { can, requireCapability, restrictionMessage } from "../services/accessPolicy.js";
import { fail, ok } from "../utils/http.js";
import { ensurePairThread } from "../services/threads.js";
import { broadcastThreadMessage } from "../ws/chatHub.js";
import { maskContactInfo } from "../services/escrow.js";

export const messagesRouter = Router();

messagesRouter.use(requireAuth);

function threadKeyFor(userId: string, peerCreatorId: number) {
  return `${userId}:${peerCreatorId}`;
}

function isNumericId(value: string) {
  return /^\d+$/.test(value);
}

/** What a creator sees when they tap a brand in chat. Never the brand's phone or email. */
async function brandCard(brand: NonNullable<Awaited<ReturnType<typeof store.findUserById>>>, viewerId: string) {
  const p = (brand.profile || {}) as Record<string, unknown>;
  const loc = (p.location || {}) as { city?: string; label?: string };
  const withYou = (await store.listBookings({ brandUserId: brand.id })).filter((b) => b.creatorUserId === viewerId);
  const all = await store.listBookings({ brandUserId: brand.id });
  return {
    kind: "brand" as const,
    company: typeof p.company === "string" ? p.company : brand.name,
    industry: typeof p.industry === "string" ? p.industry : undefined,
    city: brand.city || loc.city || undefined,
    memberSince: brand.createdAt,
    verified: Boolean(brand.identityVerified || brand.phoneVerified || brand.emailVerified),
    bookingsWithYou: withYou.length,
    completedWithYou: withYou.filter((b) => b.status === "completed").length,
    totalBookings: all.length,
    completedTotal: all.filter((b) => b.status === "completed").length,
  };
}

async function loadThreadPayload(userId: string, threadId: string) {
  const inbox = await store.findMessageByThread(userId, threadId);
  if (!inbox) return null;
  const chat = await store.listChatMessages(threadId);
  await store.markMessageRead(inbox.id, userId);
  const peer = inbox.peerUserId != null ? await store.findUserById(inbox.peerUserId) : null;
  return {
    threadId,
    bookingId: inbox.bookingId,
    campaign: inbox.campaign,
    peer: {
      id: inbox.peerUserId,
      name: inbox.peerName || peer?.name || "Chat",
      image: inbox.peerImage || "",
      creatorId: inbox.peerCreatorId,
      profile: peer?.role === "brand" ? await brandCard(peer, userId) : undefined,
    },
    messages: chat.map((m) => ({
      id: m.id,
      senderUserId: m.senderUserId,
      text: m.text,
      createdAt: m.createdAt,
      mine: m.senderUserId === userId,
      ...(m.kind && m.kind !== "text" ? { kind: m.kind, meta: m.meta } : {}),
    })),
  };
}

messagesRouter.get("/", async (req: AuthedRequest, res) => {
  const tab = String(req.query.tab || "all");
  const all = await store.listMessages(req.user!.id);
  const creators = await store.listCreators();
  const isCreator = req.user!.role === "creator";
  // Older booking notices on the creator side were saved without the brand's details.
  // Recover the brand from the "Brand · deliverable" label and link the existing chat.
  const threadsByPeer = new Map<string, { peerUserId?: string; threadId?: string; peerImage?: string }>();
  for (const m of all) {
    if (m.peerName && m.threadId && !threadsByPeer.has(m.peerName)) {
      threadsByPeer.set(m.peerName, { peerUserId: m.peerUserId, threadId: m.threadId, peerImage: m.peerImage });
    }
  }
  let messages = all.map((m) => {
    const creator = creators.find((item) => item.id === m.peerCreatorId);
    const legacyBrand =
      isCreator && !m.peerName ? (m.campaign || "").split(" · ")[0].trim() || "Brand" : "";
    const linked = legacyBrand ? threadsByPeer.get(legacyBrand) : undefined;
    return {
      id: m.id,
      creatorId: m.peerCreatorId,
      creatorName: m.peerName || legacyBrand || creator?.name || "Creator",
      creatorImage: m.peerImage || linked?.peerImage || (isCreator ? "" : creator?.image || ""),
      peerUserId: m.peerUserId || linked?.peerUserId,
      preview: m.preview,
      campaign: m.campaign,
      time: m.time,
      unread: m.unread,
      category: m.category,
      threadId: m.threadId || linked?.threadId,
      bookingId: m.bookingId,
    };
  });
  if (tab === "unread") messages = messages.filter((m) => m.unread > 0);
  if (tab === "campaigns") messages = messages.filter((m) => m.category === "campaigns");
  const unreadCount = all.reduce((sum, m) => sum + m.unread, 0);
  return ok(res, { messages, unreadCount });
});

/** Open or create a DM thread with a creator (brand side). */
messagesRouter.post("/open", async (req: AuthedRequest, res) => {
  try {
    const body = z
      .object({
        peerCreatorId: z.number().int().positive().optional(),
        threadId: z.string().min(1).optional(),
        campaign: z.string().optional(),
      })
      .parse(req.body);

    // Existing threads need messages.send; starting a new one needs messages.initiate.
    if (!can(req.user!, body.threadId ? "messages.send" : "messages.initiate")) {
      return fail(res, new Error(restrictionMessage(req.user!)), 403);
    }
    if (body.threadId) {
      const payload = await loadThreadPayload(req.user!.id, body.threadId);
      if (!payload) return fail(res, new Error("Thread not found"), 404);
      return ok(res, payload);
    }

    if (!body.peerCreatorId) return fail(res, new Error("peerCreatorId required"), 400);

    if (req.user!.role === "brand") {
      const { threadId } = await ensurePairThread({
        brandUserId: req.user!.id,
        brandName: req.user!.name,
        brandImage: req.user!.avatarUrl || "",
        creatorId: body.peerCreatorId,
        campaign: body.campaign || "Direct message",
      });
      const payload = await loadThreadPayload(req.user!.id, threadId);
      return ok(res, payload);
    }

    // Creator opening by peerCreatorId is unusual; resolve via own creator profile + brand peer.
    const linked = await store.findCreatorByUserId(req.user!.id);
    const existing = (await store.listMessages(req.user!.id)).find(
      (m) => m.peerCreatorId === body.peerCreatorId && m.threadId,
    );
    if (existing?.threadId) {
      const payload = await loadThreadPayload(req.user!.id, existing.threadId);
      if (payload) return ok(res, payload);
    }
    if (linked && body.peerCreatorId === linked.id) {
      return fail(res, new Error("Provide threadId for creator chats"), 400);
    }
    return fail(res, new Error("Thread not found"), 404);
  } catch (error) {
    return fail(res, error);
  }
});

messagesRouter.post("/:id/read", async (req: AuthedRequest, res) => {
  await store.markMessageRead(req.params.id, req.user!.id);
  return ok(res, { ok: true });
});

messagesRouter.post("/thread/:threadId/send", requireCapability("messages.send"), async (req: AuthedRequest, res) => {
  try {
    const threadId = req.params.threadId;
    if (isNumericId(threadId)) {
      return fail(res, new Error("Use legacy creator send for numeric ids"), 400);
    }
    const body = z.object({ text: z.string().min(1).max(2000).transform((t) => maskContactInfo(t).text) }).parse(req.body);
    const inbox = await store.findMessageByThread(req.user!.id, threadId);
    if (!inbox) return fail(res, new Error("Thread not found"), 404);

    const createdAt = new Date().toISOString();
    const message = await store.createChatMessage({
      id: nanoid(),
      threadId,
      senderUserId: req.user!.id,
      text: body.text.trim(),
      createdAt,
    });

    await store.updateMessage(inbox.id, {
      preview: body.text.trim().slice(0, 120),
      time: "now",
      unread: 0,
    });

    if (inbox.peerUserId) {
      const peerInbox = await store.findMessageByThread(inbox.peerUserId, threadId);
      if (peerInbox) {
        await store.updateMessage(peerInbox.id, {
          preview: body.text.trim().slice(0, 120),
          time: "now",
          unread: (peerInbox.unread || 0) + 1,
        });
      } else {
        await store.createMessage({
          id: nanoid(),
          userId: inbox.peerUserId,
          peerUserId: req.user!.id,
          peerName: req.user!.name,
          peerImage: req.user!.avatarUrl || "",
          preview: body.text.trim().slice(0, 120),
          campaign: inbox.campaign,
          time: "now",
          unread: 1,
          category: "campaigns",
          threadId,
          bookingId: inbox.bookingId,
        });
      }
    }

    const payload = {
      id: message.id,
      senderUserId: message.senderUserId,
      text: message.text,
      createdAt: message.createdAt,
      mine: true,
    };

    broadcastThreadMessage(
      threadId,
      {
        id: message.id,
        senderUserId: message.senderUserId,
        text: message.text,
        createdAt: message.createdAt,
      },
      { peerUserIds: inbox.peerUserId ? [inbox.peerUserId, req.user!.id] : [req.user!.id] },
    );

    return ok(res, { message: payload });
  } catch (error) {
    return fail(res, error);
  }
});

messagesRouter.get("/thread/:id", async (req: AuthedRequest, res) => {
  try {
    const id = req.params.id;

    // Real chat threads use opaque ids (nanoid). Numeric ids are legacy creator DMs.
    if (!isNumericId(id)) {
      const payload = await loadThreadPayload(req.user!.id, id);
      if (!payload) return fail(res, new Error("Thread not found"), 404);
      return ok(res, payload);
    }

    const peerCreatorId = Number(id);
    const key = threadKeyFor(req.user!.id, peerCreatorId);
    const lines = await store.listChatLines(key);
    return ok(res, {
      lines: lines.map((line) => ({
        id: line.id,
        text: line.text,
        createdAt: line.createdAt,
        mine: line.senderUserId === req.user!.id,
      })),
    });
  } catch (error) {
    return fail(res, error);
  }
});

messagesRouter.post("/thread/:id", requireCapability("messages.send"), async (req: AuthedRequest, res) => {
  try {
    const id = req.params.id;
    const body = z.object({ text: z.string().trim().min(1).max(2000).transform((t) => maskContactInfo(t).text) }).parse(req.body);

    // Prefer thread-id send path for non-numeric ids.
    if (!isNumericId(id)) {
      const inbox = await store.findMessageByThread(req.user!.id, id);
      if (!inbox) return fail(res, new Error("Thread not found"), 404);
      const createdAt = new Date().toISOString();
      const message = await store.createChatMessage({
        id: nanoid(),
        threadId: id,
        senderUserId: req.user!.id,
        text: body.text,
        createdAt,
      });
      await store.updateMessage(inbox.id, {
        preview: body.text.slice(0, 120),
        time: "now",
        unread: 0,
      });
      if (inbox.peerUserId) {
        const peerInbox = await store.findMessageByThread(inbox.peerUserId, id);
        if (peerInbox) {
          await store.updateMessage(peerInbox.id, {
            preview: body.text.slice(0, 120),
            time: "now",
            unread: (peerInbox.unread || 0) + 1,
          });
        }
      }
      broadcastThreadMessage(
        id,
        {
          id: message.id,
          senderUserId: message.senderUserId,
          text: message.text,
          createdAt: message.createdAt,
        },
        { peerUserIds: inbox.peerUserId ? [inbox.peerUserId, req.user!.id] : [req.user!.id] },
      );
      return ok(res, {
        line: {
          id: message.id,
          text: message.text,
          createdAt: message.createdAt,
          mine: true,
        },
        message: {
          id: message.id,
          senderUserId: message.senderUserId,
          text: message.text,
          createdAt: message.createdAt,
          mine: true,
        },
      });
    }

    const peerCreatorId = Number(id);
    const key = threadKeyFor(req.user!.id, peerCreatorId);
    const line = await store.createChatLine({
      id: nanoid(),
      threadKey: key,
      senderUserId: req.user!.id,
      peerCreatorId,
      text: body.text,
      createdAt: new Date().toISOString(),
    });

    await store.upsertInboxPreview({
      userId: req.user!.id,
      peerCreatorId,
      preview: body.text,
      unread: 0,
      category: "general",
    });

    const creator = await store.findCreator(peerCreatorId);
    if (creator?.userId) {
      await store.upsertInboxPreview({
        userId: creator.userId,
        peerCreatorId,
        preview: body.text,
        campaign: req.user!.name || "Brand",
        unread: 1,
        category: "general",
      });
    }

    return ok(res, {
      line: {
        id: line.id,
        text: line.text,
        createdAt: line.createdAt,
        mine: true,
      },
    });
  } catch (error) {
    return fail(res, error);
  }
});
