import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { nanoid } from "nanoid";
import { store } from "../db/store.js";
import { verifyToken } from "../utils/crypto.js";

export type OrbitlySocketServer = Server;

let io: Server | null = null;

export function getIo() {
  return io;
}

export function attachRealtime(httpServer: HttpServer) {
  io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
    path: "/socket.io",
  });

  io.use(async (socket, next) => {
    try {
      const token =
        (typeof socket.handshake.auth?.token === "string" && socket.handshake.auth.token) ||
        (typeof socket.handshake.query?.token === "string" && socket.handshake.query.token) ||
        "";
      if (!token) return next(new Error("Unauthorized"));
      const payload = await verifyToken(token);
      const user = await store.findUserById(payload.sub);
      if (!user) return next(new Error("Unauthorized"));
      socket.data.user = user;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as { id: string; name: string; role: string };
    socket.join(`user:${user.id}`);

    socket.on("chat:join", (payload: { peerCreatorId: number }) => {
      const peerCreatorId = Number(payload?.peerCreatorId);
      if (!Number.isFinite(peerCreatorId)) return;
      socket.join(`thread:${user.id}:${peerCreatorId}`);
    });

    socket.on(
      "chat:send",
      async (
        payload: { peerCreatorId: number; text: string },
        ack?: (result: { ok: boolean; line?: unknown; error?: string }) => void,
      ) => {
        try {
          const peerCreatorId = Number(payload?.peerCreatorId);
          const text = String(payload?.text || "").trim();
          if (!Number.isFinite(peerCreatorId) || !text) {
            ack?.({ ok: false, error: "Invalid message" });
            return;
          }
          const threadKey = `${user.id}:${peerCreatorId}`;
          const line = await store.createChatLine({
            id: nanoid(),
            threadKey,
            senderUserId: user.id,
            peerCreatorId,
            text,
            createdAt: new Date().toISOString(),
          });
          await store.upsertInboxPreview({
            userId: user.id,
            peerCreatorId,
            preview: text,
            unread: 0,
            category: "general",
          });
          const creator = await store.findCreator(peerCreatorId);
          if (creator?.userId) {
            await store.upsertInboxPreview({
              userId: creator.userId,
              peerCreatorId,
              preview: text,
              campaign: user.name || "Brand",
              unread: 1,
              category: "general",
            });
            io?.to(`user:${creator.userId}`).emit("chat:message", {
              peerCreatorId,
              line: { id: line.id, text: line.text, createdAt: line.createdAt, mine: false },
            });
          }
          const out = { id: line.id, text: line.text, createdAt: line.createdAt, mine: true };
          socket.emit("chat:message", { peerCreatorId, line: out });
          ack?.({ ok: true, line: out });
        } catch (error) {
          ack?.({
            ok: false,
            error: error instanceof Error ? error.message : "Send failed",
          });
        }
      },
    );

    socket.on("tracking:subscribe", (payload: { bookingId: string }) => {
      const bookingId = String(payload?.bookingId || "");
      if (bookingId) socket.join(`booking:${bookingId}`);
    });
  });

  return io;
}

export function emitBookingTracking(bookingId: string, data: unknown) {
  io?.to(`booking:${bookingId}`).emit("tracking:update", data);
}
