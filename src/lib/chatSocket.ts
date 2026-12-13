import { Capacitor } from "@capacitor/core";
import { getToken } from "./api";

type ChatSocketHandlers = {
  onMessage?: (payload: {
    threadId: string;
    message: {
      id: string;
      senderUserId: string;
      text: string;
      createdAt: string;
      mine?: boolean;
      kind?: import("../types").ChatLine["kind"];
      meta?: import("../types").ChatLine["meta"];
    };
  }) => void;
  onTyping?: (payload: { threadId: string; userId: string }) => void;
  onStatus?: (status: "connecting" | "open" | "closed") => void;
};

export function resolveWsBases() {
  if (import.meta.env.VITE_WS_URL) return [String(import.meta.env.VITE_WS_URL)];
  if (import.meta.env.VITE_API_URL) {
    try {
      const api = new URL(import.meta.env.VITE_API_URL, window.location.origin);
      const wsProto = api.protocol === "https:" ? "wss:" : "ws:";
      return [`${wsProto}//${api.host}/ws/chat`];
    } catch {
      /* fall through */
    }
  }
  if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() === "android") {
      return ["ws://10.0.2.2:3001/ws/chat", "ws://localhost:3001/ws/chat"];
    }
    return ["ws://localhost:3001/ws/chat"];
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  // Prefer same-origin (Vite proxies /ws → API) then direct API port.
  return [
    `${proto}//${window.location.host}/ws/chat`,
    `${proto}//${window.location.hostname}:3001/ws/chat`,
  ];
}

export function connectChatSocket(threadId: string, handlers: ChatSocketHandlers = {}) {
  const token = getToken();
  if (!token) {
    handlers.onStatus?.("closed");
    return { close() {}, sendTyping() {} };
  }

  const bases = resolveWsBases();
  let index = 0;
  let socket: WebSocket | null = null;
  let closed = false;
  let joined = false;
  let retryTimer: number | undefined;
  let typingTimer: number | undefined;

  const connect = () => {
    if (closed) return;
    handlers.onStatus?.("connecting");
    const base = bases[Math.min(index, bases.length - 1)];
    const url = `${base}?token=${encodeURIComponent(token)}`;
    socket = new WebSocket(url);

    socket.onopen = () => {
      handlers.onStatus?.("open");
      socket?.send(JSON.stringify({ type: "join", threadId }));
      joined = true;
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data));
        if (data?.type === "message" && data.threadId === threadId) {
          handlers.onMessage?.(data);
        }
        if (data?.type === "typing" && data.threadId === threadId) {
          handlers.onTyping?.(data);
        }
      } catch {
        /* ignore */
      }
    };

    socket.onclose = () => {
      handlers.onStatus?.("closed");
      joined = false;
      if (closed) return;
      index += 1;
      retryTimer = window.setTimeout(connect, 1400);
    };

    socket.onerror = () => {
      socket?.close();
    };
  };

  connect();

  return {
    close() {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (typingTimer) window.clearTimeout(typingTimer);
      if (joined && socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "leave", threadId }));
      }
      socket?.close();
    },
    sendTyping() {
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      if (typingTimer) return;
      socket.send(JSON.stringify({ type: "typing", threadId }));
      typingTimer = window.setTimeout(() => {
        typingTimer = undefined;
      }, 1200);
    },
  };
}

/**
 * App-wide connection for events addressed to the signed-in user (booking notifications).
 * Reconnects on its own; returns a function that closes it.
 */
export function connectUserSocket(onNotification: (notification: unknown) => void) {
  const token = getToken();
  if (!token) return () => {};
  const bases = resolveWsBases();
  let index = 0;
  let socket: WebSocket | null = null;
  let closed = false;
  let retryTimer: number | undefined;

  const connect = () => {
    if (closed) return;
    const base = bases[index % bases.length];
    socket = new WebSocket(`${base}?token=${encodeURIComponent(token)}`);
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data));
        if (data?.type === "notification") onNotification(data.notification);
      } catch {
        /* ignore */
      }
    };
    socket.onclose = () => {
      if (closed) return;
      index += 1;
      retryTimer = window.setTimeout(connect, Math.min(15_000, 1500 * index));
    };
    socket.onerror = () => socket?.close();
  };

  connect();
  return () => {
    closed = true;
    if (retryTimer) window.clearTimeout(retryTimer);
    socket?.close();
  };
}
