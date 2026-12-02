import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import { useAppStore } from "../../store/AppStore";
import type { Booking } from "../../types";

/** Full-screen popup when a brand sends an instant booking request. */
export function InstantBookingPopup({
  onOpenWork,
  onOpenChat,
}: {
  onOpenWork?: () => void;
  onOpenChat?: (threadId: string) => void;
}) {
  const { updateBookingStatus, refreshBookings } = useAppStore();
  const [request, setRequest] = useState<Booking | null>(null);
  useOrbitOverlay(Boolean(request));
  const [phase, setPhase] = useState<"request" | "accepted">("request");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [startOtp, setStartOtp] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const data = await api.listBookings();
      const pendingInstant = (data.bookings || []).find(
        (b) =>
          b.status === "pending" &&
          (b.bookingType === "instant" || b.mode === "instant") &&
          !dismissedIds.includes(b.id),
      );
      if (pendingInstant) {
        setRequest(pendingInstant);
        setPhase("request");
        return;
      }
      // Keep accepted sheet open if we're mid-flow.
      if (phase === "accepted" && request) return;
      setRequest(null);
      setPhase("request");
    } catch {
      /* keep quiet if offline */
    }
  }, [dismissedIds, phase, request]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(id);
  }, [load]);

  if (!request) return null;

  const close = () => {
    setDismissedIds((ids) => [...ids, request.id]);
    setRequest(null);
    setPhase("request");
    setStartOtp("");
    setError("");
    setOtpError("");
  };

  const respond = async (status: "accepted" | "rejected") => {
    setBusy(true);
    setError("");
    try {
      let booking = await updateBookingStatus(request.id, status);
      await refreshBookings();
      if (status === "accepted") {
        if (!booking.threadId) {
          try {
            const data = await api.listBookings();
            const fresh = (data.bookings || []).find((b) => b.id === booking.id);
            if (fresh?.threadId) booking = fresh;
          } catch {
            /* keep status booking */
          }
        }
        setRequest(booking);
        setPhase("accepted");
        return;
      }
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update booking");
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async () => {
    if (startOtp.length < 4) return;
    setOtpBusy(true);
    setOtpError("");
    try {
      await api.verifyBookingStart(request.id, startOtp);
      close();
      onOpenWork?.();
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : "Invalid OTP");
    } finally {
      setOtpBusy(false);
    }
  };

  const openChat = async () => {
    if (!onOpenChat) return;
    setChatBusy(true);
    setError("");
    try {
      const data = await api.openBookingChat(request.id);
      if (data.booking) setRequest(data.booking);
      if (!data.threadId) {
        setError("Could not open chat");
        return;
      }
      onOpenChat(data.threadId);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat");
    } finally {
      setChatBusy(false);
    }
  };

  const whenValue = [request.date, request.time].filter(Boolean).join(" · ");
  const accepted = phase === "accepted";

  return createPortal(
    <div className="request-status-layer" role="dialog" aria-label="Instant booking request">
      <section
        className={`request-status-popup instant-booking-popup${accepted ? " accepted" : ""}`}
      >
        <button className="request-popup-close" type="button" aria-label="Dismiss" onClick={close}>
          <Icon name="close" size={16} />
        </button>

        {!accepted ? (
          <>
            <div className="ibp-icon" aria-hidden>
              <Icon name="briefcase" size={22} />
            </div>
            <small className="ibp-eyebrow">Instant booking request</small>
            <h2 className="ibp-title">
              {request.brandName || "A brand"} wants to book you now
            </h2>
            <p className="ibp-amount">{formatInr(request.price)}</p>
            <span className="ibp-amount-label">Payout</span>
            <dl className="ibp-facts">
              <div className="ibp-fact">
                <dt>Deliverable</dt>
                <dd>{request.deliverable || "—"}</dd>
              </div>
              {whenValue ? (
                <div className="ibp-fact">
                  <dt>When</dt>
                  <dd>{whenValue}</dd>
                </div>
              ) : null}
              {request.location ? (
                <div className="ibp-fact">
                  <dt>Where</dt>
                  <dd>{request.location}</dd>
                </div>
              ) : null}
              {request.brief ? (
                <div className="ibp-fact ibp-fact-brief">
                  <dt>Brief</dt>
                  <dd>{request.brief}</dd>
                </div>
              ) : null}
            </dl>
            {error ? <p className="booking-error ibp-error">{error}</p> : null}
            <div className="ibp-actions">
              <button
                type="button"
                className="incoming-decline"
                disabled={busy}
                onClick={() => void respond("rejected")}
              >
                Decline
              </button>
              <button
                type="button"
                className="incoming-accept"
                disabled={busy}
                onClick={() => void respond("accepted")}
              >
                {busy ? "Updating…" : "Accept request"}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="ibp-icon ibp-icon-success" aria-hidden>
              <Icon name="check" size={22} />
            </div>
            <small className="ibp-eyebrow">Request accepted</small>
            <h2 className="ibp-title">You’re booked. Finish setup to start.</h2>
            <p className="ibp-accepted-copy">
              Ask the brand for the start OTP, then chat to align on the brief.
            </p>

            <div className="request-progress">
              <div className="done">
                <span>
                  <Icon name="check" size={10} />
                </span>
                <small>Sent</small>
              </div>
              <i className="done" />
              <div className="done">
                <span>
                  <Icon name="check" size={10} />
                </span>
                <small>Accepted</small>
              </div>
              <i />
              <div className="waiting">
                <span>
                  <Icon name="message" size={10} />
                </span>
                <small>Chat</small>
              </div>
            </div>

            <div className="ibp-otp-card">
              <label htmlFor="ibp-start-otp">Start OTP from brand</label>
              <div className="ibp-otp-row">
                <input
                  id="ibp-start-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="••••••"
                  value={startOtp}
                  onChange={(event) => {
                    setStartOtp(event.target.value.replace(/\D/g, "").slice(0, 6));
                    setOtpError("");
                  }}
                />
                <button
                  type="button"
                  className="incoming-accept"
                  disabled={otpBusy || startOtp.length < 4}
                  onClick={() => void verifyOtp()}
                >
                  {otpBusy ? "Verifying…" : "Start shoot"}
                </button>
              </div>
              {otpError ? <p className="booking-error ibp-error">{otpError}</p> : null}
            </div>

            <button
              type="button"
              className="request-chat-button"
              disabled={!onOpenChat || chatBusy}
              onClick={() => void openChat()}
            >
              <Icon name="message" size={15} />
              {chatBusy ? "Opening chat…" : "Start chatting"}
            </button>
            {error ? <p className="booking-error ibp-error">{error}</p> : null}
          </>
        )}

        {!accepted ? (
          <button
            type="button"
            className="request-keep-swiping ibp-secondary"
            onClick={close}
          >
            Dismiss
          </button>
        ) : (
          <button type="button" className="request-keep-swiping ibp-secondary" onClick={close}>
            Close
          </button>
        )}
      </section>
    </div>,
    document.body,
  );
}
