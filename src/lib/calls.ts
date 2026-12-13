import { useSyncExternalStore } from "react";
import { getToken } from "./api";
import { resolveWsBases } from "./chatSocket";
import { haptic } from "./haptics";

/**
 * In-app voice calls between a brand and a creator who share a chat thread.
 * No phone numbers: audio goes peer to peer over WebRTC, and the API server only relays the
 * set-up messages (ring, accept, offer/answer, network candidates) between the two people.
 */

export type CallPeer = { name: string; image?: string };
export type CallStatus = "idle" | "outgoing" | "incoming" | "connecting" | "active" | "ended";
export type EndReason = "ended" | "declined" | "busy" | "no-answer" | "unavailable" | "failed" | "missed";

export type CallState = {
  status: CallStatus;
  callId: string;
  threadId: string;
  peer: CallPeer;
  /** I started the call. */
  outgoing: boolean;
  startedAt?: number;
  muted: boolean;
  micBlocked: boolean;
  reason?: EndReason;
};

const IDLE: CallState = { status: "idle", callId: "", threadId: "", peer: { name: "" }, outgoing: false, muted: false, micBlocked: false };
let state: CallState = IDLE;
const listeners = new Set<() => void>();
const setState = (patch: Partial<CallState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export function useCall() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/* ---------------- signalling socket ---------------- */

let socket: WebSocket | null = null;
let socketToken = "";
let retry: number | undefined;
let attempt = 0;
const outbox: string[] = [];

function send(action: string, data?: unknown) {
  const msg = JSON.stringify({ type: "call", action, threadId: state.threadId, callId: state.callId, data });
  if (socket?.readyState === WebSocket.OPEN) socket.send(msg);
  else outbox.push(msg);
}

/** Opens (or keeps) the connection that receives calls. Call whenever the app is signed in. */
export function ensureCallSocket() {
  const token = getToken();
  if (!token) return;
  if (socket && socketToken === token && socket.readyState <= WebSocket.OPEN) return;
  socket?.close();
  socketToken = token;
  const bases = resolveWsBases();
  socket = new WebSocket(`${bases[attempt % bases.length]}?token=${encodeURIComponent(token)}`);
  const ws = socket;
  ws.onopen = () => {
    attempt = 0;
    while (outbox.length) ws.send(outbox.shift()!);
  };
  ws.onmessage = (e) => {
    try {
      const msg = JSON.parse(String(e.data));
      if (msg?.type === "call") void onRelay(msg);
    } catch {
      /* not for us */
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    attempt += 1;
    window.clearTimeout(retry);
    retry = window.setTimeout(ensureCallSocket, Math.min(15_000, 1200 * attempt));
  };
  ws.onerror = () => ws.close();
}

/* ---------------- WebRTC ---------------- */

const ICE: RTCIceServer[] = (() => {
  try {
    const custom = import.meta.env.VITE_ICE_SERVERS;
    if (custom) return JSON.parse(String(custom)) as RTCIceServer[];
  } catch {
    /* fall back */
  }
  // STUN finds a direct path; add a TURN server in VITE_ICE_SERVERS for strict mobile networks.
  return [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
})();

let pc: RTCPeerConnection | null = null;
let mic: MediaStream | null = null;
let audioEl: HTMLAudioElement | null = null;
let pendingIce: RTCIceCandidateInit[] = [];
let ringTimer: number | undefined;
let endTimer: number | undefined;

async function getMic() {
  if (mic) return mic;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    setState({ micBlocked: false });
  } catch {
    // No mic permission: still connect so they can hear the other side, and say so on screen.
    setState({ micBlocked: true });
  }
  return mic;
}

async function makePeer() {
  pc?.close();
  const peer = new RTCPeerConnection({ iceServers: ICE });
  pc = peer;
  const stream = await getMic();
  if (stream) stream.getTracks().forEach((t) => peer.addTrack(t, stream));
  else peer.addTransceiver("audio", { direction: "recvonly" });
  peer.onicecandidate = (e) => {
    if (e.candidate) send("signal", { candidate: e.candidate.toJSON() });
  };
  peer.ontrack = (e) => {
    if (!audioEl) {
      audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      audioEl.setAttribute("playsinline", "");
      document.body.appendChild(audioEl);
    }
    audioEl.srcObject = e.streams[0] ?? new MediaStream([e.track]);
    void audioEl.play().catch(() => {});
  };
  peer.onconnectionstatechange = () => {
    if (peer !== pc) return;
    if (peer.connectionState === "connected" && state.status !== "active") {
      stopTone();
      haptic.success();
      setState({ status: "active", startedAt: Date.now() });
    }
    if (peer.connectionState === "failed") finish("failed", true);
  };
  return peer;
}

async function flushIce() {
  if (!pc?.remoteDescription) return;
  for (const c of pendingIce) await pc.addIceCandidate(c).catch(() => {});
  pendingIce = [];
}

/* ---------------- tones ---------------- */

let toneCtx: AudioContext | null = null;
let toneTimer: number | undefined;
function playTone(kind: "ring" | "ringback") {
  stopTone();
  try {
    toneCtx = new AudioContext();
    const ctx = toneCtx;
    const beep = () => {
      const pattern = kind === "ring" ? [0, 0.4, 0.6] : [0];
      for (const at of pattern) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = kind === "ring" ? 880 : 440;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
        g.gain.exponentialRampToValueAtTime(kind === "ring" ? 0.12 : 0.06, ctx.currentTime + at + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + (kind === "ring" ? 0.3 : 1.2));
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + at);
        o.stop(ctx.currentTime + at + 1.3);
      }
      if (kind === "ring" && "vibrate" in navigator) navigator.vibrate?.([300, 200, 300]);
    };
    beep();
    toneTimer = window.setInterval(beep, kind === "ring" ? 2000 : 3000);
  } catch {
    /* no audio: the screen still shows the call */
  }
}
function stopTone() {
  window.clearInterval(toneTimer);
  void toneCtx?.close().catch(() => {});
  toneCtx = null;
}

/* ---------------- flow ---------------- */

function cleanup() {
  window.clearTimeout(ringTimer);
  stopTone();
  pc?.close();
  pc = null;
  mic?.getTracks().forEach((t) => t.stop());
  mic = null;
  pendingIce = [];
  if (audioEl) {
    audioEl.srcObject = null;
    audioEl.remove();
    audioEl = null;
  }
}

/** Hang up locally; `tell` also tells the other side. Shows the end state briefly, then clears. */
function finish(reason: EndReason, tell: boolean) {
  if (state.status === "idle") return;
  if (tell) send("end");
  cleanup();
  setState({ status: "ended", reason });
  window.clearTimeout(endTimer);
  endTimer = window.setTimeout(() => {
    if (state.status === "ended") setState(IDLE);
  }, 1800);
}

export function startCall(threadId: string, peer: CallPeer) {
  if (state.status !== "idle" && state.status !== "ended") return;
  ensureCallSocket();
  window.clearTimeout(endTimer);
  const callId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  setState({ ...IDLE, status: "outgoing", callId, threadId, peer, outgoing: true });
  haptic.medium();
  // Ask for the mic now, inside the tap, so the browser prompt appears right away.
  void getMic();
  send("ring");
  playTone("ringback");
  ringTimer = window.setTimeout(() => {
    if (state.status === "outgoing") finish("no-answer", true);
  }, 35_000);
}

export async function acceptCall() {
  if (state.status !== "incoming") return;
  stopTone();
  window.clearTimeout(ringTimer);
  setState({ status: "connecting" });
  haptic.medium();
  await getMic();
  send("accept");
}

export function declineCall() {
  if (state.status !== "incoming") return;
  send("decline");
  cleanup();
  setState({ status: "ended", reason: "declined" });
  endTimer = window.setTimeout(() => setState(IDLE), 900);
}

export function endCall() {
  finish("ended", true);
}

export function toggleMute() {
  const muted = !state.muted;
  mic?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  setState({ muted });
  haptic.selection();
}

type Relay = {
  action: "ring" | "accept" | "decline" | "busy" | "end" | "signal" | "unavailable";
  threadId: string;
  callId: string;
  from?: { name?: string; image?: string };
  data?: { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
};

async function onRelay(m: Relay) {
  if (m.action === "ring") {
    if (state.status !== "idle" && state.status !== "ended") {
      // Already on a call: tell this caller we're busy, without touching our own call.
      socket?.send(JSON.stringify({ type: "call", action: "busy", threadId: m.threadId, callId: m.callId }));
      return;
    }
    window.clearTimeout(endTimer);
    setState({
      ...IDLE,
      status: "incoming",
      callId: m.callId,
      threadId: m.threadId,
      peer: { name: m.from?.name || "Orbitly user", image: m.from?.image },
      outgoing: false,
    });
    playTone("ring");
    haptic.warning();
    ringTimer = window.setTimeout(() => {
      if (state.status === "incoming") finish("missed", false);
    }, 40_000);
    return;
  }
  if (m.callId !== state.callId) return;

  switch (m.action) {
    case "accept": {
      if (state.status !== "outgoing") return;
      window.clearTimeout(ringTimer);
      stopTone();
      setState({ status: "connecting" });
      const peer = await makePeer();
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      send("signal", { sdp: peer.localDescription?.toJSON() });
      return;
    }
    case "signal": {
      const { sdp, candidate } = m.data || {};
      if (sdp?.type === "offer") {
        const peer = await makePeer();
        await peer.setRemoteDescription(sdp);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        send("signal", { sdp: peer.localDescription?.toJSON() });
        await flushIce();
      } else if (sdp?.type === "answer" && pc) {
        await pc.setRemoteDescription(sdp);
        await flushIce();
      } else if (candidate) {
        if (pc?.remoteDescription) await pc.addIceCandidate(candidate).catch(() => {});
        else pendingIce.push(candidate);
      }
      return;
    }
    case "decline":
      return finish("declined", false);
    case "busy":
      return finish("busy", false);
    case "unavailable":
      return finish("unavailable", false);
    case "end":
      return finish(state.status === "incoming" ? "missed" : "ended", false);
  }
}
