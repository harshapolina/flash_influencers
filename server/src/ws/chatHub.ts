import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { store } from "../db/store.js";
import { userForToken } from "../middleware/auth.js";
import { can } from "../services/accessPolicy.js";

type Client = {
  ws: WebSocket;
  userId: string;
  rooms: Set<string>;
};

type Outbound =
  | { type: "ready"; userId: string }
  | { type: "joined"; threadId: string }
  | { type: "message"; threadId: string; message: ChatPayload }
  | { type: "typing"; threadId: string; userId: string; name?: string }
  | { type: "error"; error: string }
  | { type: "notification"; notification: unknown }
  | { type: "account"; accountStatus: string }
  | CallRelay;

/**
 * In-app voice calls (WebRTC). The server only relays call set-up between the two people of a
 * chat thread: nobody's phone number is ever used or shown, and the audio goes peer to peer.
 */
type CallAction = "ring" | "accept" | "decline" | "busy" | "end" | "signal" | "unavailable";
type CallRelay = {
  type: "call";
  action: CallAction;
  threadId: string;
  callId: string;
  from?: { userId: string; name?: string; image?: string };
  data?: unknown;
};
const CALL_ACTIONS = new Set<CallAction>(["ring", "accept", "decline", "busy", "end", "signal"]);

export type ChatPayload = {
  kind?: "text" | "offer" | "deal";
  meta?: { bookingId: string; offerId?: string; amount?: number; by?: "brand" | "creator" };
  id: string;
  senderUserId: string;
  text: string;
  createdAt: string;
  mine?: boolean;
};

const clients = new Set<Client>();

function send(ws: WebSocket, payload: Outbound) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
}

function roomOf(threadId: string) {
  return `thread:${threadId}`;
}

export function broadcastThreadMessage(
  threadId: string,
  message: ChatPayload,
  opts?: { exceptUserId?: string; peerUserIds?: string[] },
) {
  const room = roomOf(threadId);
  const peerSet = new Set(opts?.peerUserIds || []);
  for (const client of clients) {
    const inRoom = client.rooms.has(room);
    const isPeer = peerSet.has(client.userId);
    if (!inRoom && !isPeer) continue;
    if (opts?.exceptUserId && client.userId === opts.exceptUserId) continue;
    send(client.ws, {
      type: "message",
      threadId,
      message: { ...message, mine: message.senderUserId === client.userId },
    });
  }
}

/** Drops every live connection of a user (blocked / deleted / sessions revoked). */
export function closeUserConnections(userId: string) {
  for (const client of [...clients]) {
    if (client.userId !== userId) continue;
    send(client.ws, { type: "error", error: "Session revoked" });
    client.ws.close(4401, "revoked");
    clients.delete(client);
  }
}

/** Delivers a payload to every open connection of one user (all their tabs/devices). */
export function sendToUser(userId: string, payload: Outbound) {
  let delivered = 0;
  for (const client of clients) {
    if (client.userId !== userId) continue;
    send(client.ws, payload);
    delivered += 1;
  }
  return delivered;
}

export function attachChatHub(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: "/ws/chat" });

  wss.on("connection", async (ws, req: IncomingMessage) => {
    let client: Client | null = null;
    try {
      const url = new URL(req.url || "", "http://localhost");
      const token = url.searchParams.get("token") || "";
      if (!token) {
        send(ws, { type: "error", error: "Unauthorized" });
        ws.close();
        return;
      }
      // Same checks as HTTP: revoked tokens and blocked accounts can't subscribe.
      const { user } = await userForToken(token);
      if (!user) {
        send(ws, { type: "error", error: "Unauthorized" });
        ws.close();
        return;
      }
      client = { ws, userId: user.id, rooms: new Set() };
      clients.add(client);
      send(ws, { type: "ready", userId: user.id });
    } catch {
      send(ws, { type: "error", error: "Invalid token" });
      ws.close();
      return;
    }

    ws.on("message", async (raw) => {
      if (!client) return;
      let data: any;
      try {
        data = JSON.parse(String(raw));
      } catch {
        send(ws, { type: "error", error: "Bad payload" });
        return;
      }

      if (data?.type === "join" && typeof data.threadId === "string") {
        // Re-check the account on every subscription: suspensions apply to open sockets too.
        const fresh = await store.findUserById(client.userId);
        if (!fresh || !can(fresh, "messages.send")) {
          send(ws, { type: "error", error: "Not allowed" });
          return;
        }
        const inbox = await store.findMessageByThread(client.userId, data.threadId);
        if (!inbox) {
          send(ws, { type: "error", error: "Thread not found" });
          return;
        }
        client.rooms.add(roomOf(data.threadId));
        send(ws, { type: "joined", threadId: data.threadId });
        return;
      }

      if (data?.type === "leave" && typeof data.threadId === "string") {
        client.rooms.delete(roomOf(data.threadId));
        return;
      }

      if (
        data?.type === "call" &&
        typeof data.threadId === "string" &&
        typeof data.callId === "string" &&
        data.callId.length <= 64 &&
        CALL_ACTIONS.has(data.action)
      ) {
        const reply = (action: CallAction) => send(ws, { type: "call", action, threadId: data.threadId, callId: data.callId });
        // SDP and ICE candidates are small; anything bigger isn't a call message.
        if (JSON.stringify(data.data ?? null).length > 24_000) return reply("end");
        const fresh = await store.findUserById(client.userId);
        if (!fresh || !can(fresh, "messages.send")) return reply("unavailable");
        // Only the two people in this thread can call each other.
        const mine = await store.findMessageByThread(client.userId, data.threadId);
        const peerId = mine?.peerUserId;
        const theirs = peerId ? await store.findMessageByThread(peerId, data.threadId) : null;
        if (!peerId || !theirs) return reply("unavailable");
        const delivered = sendToUser(peerId, {
          type: "call",
          action: data.action,
          threadId: data.threadId,
          callId: data.callId,
          // How the caller appears to the person being called: their name in that person's inbox.
          from: { userId: client.userId, name: theirs.peerName, image: theirs.peerImage },
          data: data.action === "signal" ? data.data : undefined,
        });
        if (!delivered && data.action === "ring") reply("unavailable");
        return;
      }

      if (data?.type === "typing" && typeof data.threadId === "string") {
        const room = roomOf(data.threadId);
        for (const other of clients) {
          if (other === client || !other.rooms.has(room)) continue;
          send(other.ws, {
            type: "typing",
            threadId: data.threadId,
            userId: client.userId,
          });
        }
      }
    });

    ws.on("close", () => {
      if (client) clients.delete(client);
    });
  });

  return wss;
}
