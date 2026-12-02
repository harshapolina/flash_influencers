import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import type { Creator } from "../../types";

/** Brand-side status sheet after an instant booking: wait → OTP → chat from the button only. */
export function BrandInstantStatusPopup({
  bookingId,
  creator,
  threadId: initialThreadId,
  onClose,
  onOpenChat,
}: {
  bookingId: string;
  creator: Creator;
  threadId?: string;
  onClose: () => void;
  onOpenChat: (threadId: string) => void;
}) {
  useOrbitOverlay();
  const [status, setStatus] = useState<"pending" | "accepted" | "rejected">("pending");
  const [threadId, setThreadId] = useState(initialThreadId || "");
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const data = await api.listBookings();
      const booking = (data.bookings || []).find((b) => b.id === bookingId);
      if (!booking) return;
      if (booking.threadId) setThreadId(booking.threadId);
      if (booking.status === "accepted" || booking.status === "in_progress") {
        setStatus("accepted");
      } else if (booking.status === "rejected") {
        setStatus("rejected");
      } else {
        setStatus("pending");
      }
    } catch {
      /* keep last known status */
    }
  }, [bookingId]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const generateOtp = async () => {
    setOtpBusy(true);
    setOtpError("");
    try {
      const data = await api.issueBookingStartOtp(bookingId);
      setOtpCode(data.code);
      if (data.booking.threadId) setThreadId(data.booking.threadId);
      setStatus("accepted");
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : "Could not generate OTP");
    } finally {
      setOtpBusy(false);
    }
  };

  const accepted = status === "accepted";
  const firstName = creator.name.split(" ")[0];

  const sheet = (
    <div className="request-status-layer" role="dialog" aria-label="Instant booking status">
      <section className={`request-status-popup ${accepted ? "accepted" : ""}`}>
        <button className="request-popup-close" type="button" aria-label="Dismiss" onClick={onClose}>
          <Icon name="close" size={15} />
        </button>
        <div className="request-popup-person">
          <img src={creator.image} alt={creator.name} />
          <span>
            <Icon name={accepted ? "check" : status === "rejected" ? "close" : "clock"} size={18} />
          </span>
        </div>
        <small>
          {status === "rejected"
            ? "REQUEST DECLINED"
            : accepted
              ? "REQUEST ACCEPTED"
              : "REQUEST SENT"}
        </small>
        <h2>
          {status === "rejected"
            ? `${firstName} declined your request.`
            : accepted
              ? `${firstName} accepted your request.`
              : `Your request is with ${firstName}.`}
        </h2>
        <p>
          {status === "rejected"
            ? "You can keep swiping for another creator."
            : accepted
              ? "Generate a start OTP for the shoot, then chat to align on the brief."
              : "We’ll notify you when they respond. Chat stays locked until they accept."}
        </p>

        <div className="request-progress">
          <div className="done">
            <span>
              <Icon name="check" size={10} />
            </span>
            <small>Sent</small>
          </div>
          <i className={accepted || status === "rejected" ? "done" : ""} />
          <div className={accepted ? "done" : status === "rejected" ? "locked" : "waiting"}>
            <span>
              <Icon
                name={accepted ? "check" : status === "rejected" ? "close" : "clock"}
                size={10}
              />
            </span>
            <small>
              {accepted ? "Accepted" : status === "rejected" ? "Declined" : "Waiting"}
            </small>
          </div>
          <i className={accepted ? "done" : ""} />
          <div className={accepted ? "done" : "locked"}>
            <span>
              <Icon name="message" size={10} />
            </span>
            <small>Chat</small>
          </div>
        </div>

        {accepted ? (
          <div className="ibp-otp-card">
            <label>Start OTP for creator</label>
            {otpCode ? (
              <div className="brand-otp-display">
                <strong>{otpCode}</strong>
                <small>Share this code with {firstName} on-site</small>
              </div>
            ) : (
              <button
                type="button"
                className="incoming-accept brand-otp-generate"
                disabled={otpBusy}
                onClick={() => void generateOtp()}
              >
                {otpBusy ? "Generating…" : "Generate start OTP"}
              </button>
            )}
            {otpError ? <p className="booking-error ibp-error">{otpError}</p> : null}
            {otpCode ? (
              <button
                type="button"
                className="request-keep-swiping brand-otp-regen"
                disabled={otpBusy}
                onClick={() => void generateOtp()}
              >
                {otpBusy ? "Refreshing…" : "Generate new OTP"}
              </button>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          className="request-chat-button"
          disabled={!accepted}
          onClick={() => {
            if (!accepted) return;
            void (async () => {
              try {
                const data = await api.openBookingChat(bookingId);
                const nextThread = data.threadId || threadId;
                if (data.threadId) setThreadId(data.threadId);
                if (!nextThread) return;
                onOpenChat(nextThread);
                onClose();
              } catch {
                if (threadId) {
                  onOpenChat(threadId);
                  onClose();
                }
              }
            })();
          }}
        >
          <Icon name={accepted ? "message" : "shield"} size={15} />
          {accepted ? "Start chatting" : "Chat unlocks after acceptance"}
        </button>
        <button type="button" className="request-keep-swiping" onClick={onClose}>
          {status === "pending" ? "Keep swiping" : "Done"}
        </button>
      </section>
    </div>
  );

  return createPortal(sheet, document.body);
}
