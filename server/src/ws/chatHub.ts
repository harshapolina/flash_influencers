import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { store } from "../db/store.js";
import { verifyToken } from "../utils/crypto.js";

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
  | { type: "error"; error: string };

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
      const payload = await verifyToken(token);
      const user = await store.findUserById(payload.sub);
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
