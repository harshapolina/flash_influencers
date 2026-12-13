import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Icon } from "../../lib/icons";
import { acceptCall, declineCall, endCall, ensureCallSocket, toggleMute, useCall, type CallState } from "../../lib/calls";
import { useBackHandler } from "../../lib/backButton";
import "./calls.css";

const REASON: Record<string, string> = {
  ended: "Call ended",
  declined: "Declined",
  busy: "On another call",
  "no-answer": "No answer",
  unavailable: "Not reachable right now",
  failed: "Couldn't connect",
  missed: "Missed call",
};

function useTimer(since?: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [since]);
  if (!since) return "";
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const statusLine = (c: CallState, timer: string) =>
  c.status === "outgoing"
    ? "Calling…"
    : c.status === "incoming"
      ? "Orbitly voice call"
      : c.status === "connecting"
        ? "Connecting…"
        : c.status === "active"
          ? timer
          : REASON[c.reason || "ended"];

/** Full-screen in-app call: incoming, ringing, live and ended states. Mounted once per app. */
export function CallLayer() {
  const call = useCall();
  const reduce = useReducedMotion();
  const timer = useTimer(call.status === "active" ? call.startedAt : undefined);

  // Signed in → keep the line open so calls can come in on any screen.
  useEffect(() => {
    ensureCallSocket();
  }, []);

  // Back during a call ends it (or declines an incoming one), instead of leaving the call screen behind.
  const open = call.status !== "idle";
  useBackHandler(() => (call.status === "incoming" ? declineCall() : endCall()), open && call.status !== "ended");

  const ringing = call.status === "outgoing" || call.status === "incoming";
  const initial = (call.peer.name || "?").slice(0, 1).toUpperCase();

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="call"
          className={`call-screen is-${call.status}`}
          role="dialog"
          aria-modal="true"
          aria-label={`Call with ${call.peer.name}`}
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
        >
          {call.peer.image && <div className="call-backdrop" style={{ backgroundImage: `url(${call.peer.image})` }} aria-hidden="true" />}

          <div className="call-private">
            <Icon name="lock" size={12} /> Number stays private
          </div>

          <div className="call-who">
            <div className={`call-avatar${ringing ? " is-ringing" : ""}`}>
              {call.peer.image ? <img src={call.peer.image} alt="" /> : <span>{initial}</span>}
            </div>
            <h2>{call.peer.name}</h2>
            <p className={call.status === "active" ? "is-timer" : ""} aria-live="polite">
              {statusLine(call, timer)}
            </p>
            {call.micBlocked && call.status !== "ended" && call.status !== "incoming" && (
              <small className="call-warn">Mic is blocked · they can't hear you</small>
            )}
          </div>

          {call.status === "incoming" ? (
            <div className="call-actions two">
              <button type="button" className="call-btn decline" onClick={declineCall} aria-label="Decline">
                <span>
                  <Icon name="phone" size={28} />
                </span>
                Decline
              </button>
              <button type="button" className="call-btn accept" onClick={() => void acceptCall()} aria-label="Accept">
                <span>
                  <Icon name="phone" size={28} />
                </span>
                Accept
              </button>
            </div>
          ) : call.status !== "ended" ? (
            <div className="call-actions two">
              <button
                type="button"
                className={`call-btn glass${call.muted ? " on" : ""}`}
                onClick={toggleMute}
                aria-pressed={call.muted}
                aria-label={call.muted ? "Unmute" : "Mute"}
                disabled={call.micBlocked}
              >
                <span>
                  <Icon name={call.muted ? "mic-off" : "mic"} size={24} />
                </span>
                {call.muted ? "Unmute" : "Mute"}
              </button>
              <button type="button" className="call-btn decline" onClick={endCall} aria-label="End call">
                <span>
                  <Icon name="phone" size={28} />
                </span>
                End
              </button>
            </div>
          ) : (
            <div className="call-actions" />
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
