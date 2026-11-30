import { Capacitor } from "@capacitor/core";
import { getToken } from "./api";

type Handler = (payload: unknown) => void;

let socket: {
  connected: boolean;
  on: (event: string, fn: Handler) => void;
  off: (event: string, fn?: Handler) => void;
  emit: (event: string, payload?: unknown, ack?: (r: unknown) => void) => void;
  disconnect: () => void;
} | null = null;

function socketUrl() {
  if (import.meta.env.VITE_API_URL) {
    return String(import.meta.env.VITE_API_URL).replace(/\/api\/?$/, "");
  }
  if (Capacitor.isNativePlatform()) return "http://localhost:3001";
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

/** Connect Socket.IO when the client library is available; otherwise no-op. */
export async function connectRealtime() {
  const token = getToken();
  if (!token || socket?.connected) return socket;
  try {
    const { io } = await import("socket.io-client");
    socket = io(socketUrl(), {
      path: "/socket.io",
      auth: { token },
      transports: ["websocket", "polling"],
      autoConnect: true,
    }) as typeof socket;
    return socket;
  } catch {
    return null;
  }
}

export function getRealtime() {
  return socket;
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
}
