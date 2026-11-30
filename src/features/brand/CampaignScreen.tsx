import { useEffect, useState } from "react";
import { PaymentCheckout } from "../../components/sheets/PaymentCheckout";
import { ReviewSheet } from "../../components/sheets/ReviewSheet";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useAppStore } from "../../store/AppStore";
import { StatusBar } from "../../components/ui/StatusBar";
import { LiveBookingTrack } from "../booking/LiveBookingTrack";
import type { AppFlow, Booking } from "../../types";

export function CampaignScreen({
  onOpen,
  onOpenFlow,
  onChat,
  campaignPublished = false,
  paymentComplete = false,
}: {
  onOpen?: (flow: AppFlow) => void;
  onOpenFlow?: (flow: AppFlow) => void;
  onChat?: (threadId: string, creatorId: number) => void;
  campaignPublished?: boolean;
  paymentComplete?: boolean;
  onOpenExplore?: () => void;
  initialTab?: "active" | "applications" | "completed";
}) {
  const open = onOpen || onOpenFlow;
  const { issueBookingStartOtp, updateBookingStatus, refreshBookings } = useAppStore();

  const [activeTab, setActiveTab] = useState<"Active" | "Applications" | "Completed">("Active");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [otpById, setOtpById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [payBooking, setPayBooking] = useState<Booking | null>(null);
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);

  const load = async () => {
    try {
      const data = await api.listBookings();
      setBookings(data.bookings || []);
    } catch {
      setBookings([]);
    }
  };

  useEffect(() => {
    void load();
  }, [activeTab]);

  const pending = bookings.filter((b) => b.status === "pending");
  const live = bookings.filter((b) =>
    ["accepted", "on_the_way", "nearby", "arrived", "in_progress"].includes(b.status),
  );
  const done = bookings.filter((b) => b.status === "completed");
  const needsPayment = [...live, ...done].filter(
    (b) => (b.paymentStatus || "unpaid") !== "paid",
  );

  const generateOtp = async (id: string) => {
    setBusyId(id);
    setError("");
    try {
      const data = await issueBookingStartOtp(id);
      setOtpById((m) => ({ ...m, [id]: data.code }));
      await refreshBookings();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate OTP");
    } finally {
      setBusyId(null);
    }
  };

  const completeBooking = async (id: string) => {
    setBusyId(id);
    setError("");
    try {
      await updateBookingStatus(id, "completed");
      await refreshBookings();
      await load();
      const booking = bookings.find((b) => b.id === id);
      if (booking) setReviewBooking({ ...booking, status: "completed" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not complete booking";
      setError(message);
      if (/payment required/i.test(message)) {
        const unpaid = bookings.find((b) => b.id === id);
        if (unpaid) setPayBooking(unpaid);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="screen simple-screen">
      <StatusBar />
      <header className="simple-head">
        <div>
          <small>YOUR WORK</small>
          <h1>Campaigns</h1>
        </div>
        <button
          className="round-button dark"
          onClick={() => open?.({ name: "campaign-create", role: "brand" })}
          aria-label="Create campaign"
        >
          <Icon name="plus" />
        </button>
      </header>
      <div className="campaign-tabs">
        {(["Active", "Applications", "Completed"] as const).map((tab) => (
          <button
            className={activeTab === tab ? "active" : ""}
            onClick={() => setActiveTab(tab)}
            key={tab}
          >
            {tab}
            {tab === "Active" && live.length > 0 && <span>{live.length}</span>}
            {tab === "Applications" && pending.length > 0 && <span>{pending.length}</span>}
            {tab === "Completed" && done.length > 0 && <span>{done.length}</span>}
          </button>
        ))}
      </div>
      {error ? <p className="booking-error">{error}</p> : null}
      {activeTab === "Active" && (
        <>
          {needsPayment.length > 0 && (
            <div className="task-list" style={{ marginBottom: 12 }}>
              {needsPayment.map((booking) => (
                <button key={`pay-${booking.id}`} type="button" onClick={() => setPayBooking(booking)}>
                  <span className="task-icon yellow">
                    <Icon name="wallet" />
                  </span>
                  <p>
                    <strong>Payment required · {booking.creatorName || "Creator"}</strong>
                    <small>{booking.deliverable} · accepted</small>
                  </p>
                  <Icon name="chevron" />
                </button>
              ))}
            </div>
          )}
          {live.length > 0 && (
            <>
              <h3 className="small-title">Live bookings</h3>
              <div className="flow-inline-list" style={{ display: "grid", gap: 12 }}>
                {live.map((booking) => (
                  <div key={booking.id}>
                    <LiveBookingTrack
                      booking={{
                        ...booking,
                        startOtpCode: otpById[booking.id] || booking.startOtpCode,
                      }}
                      role="brand"
                      onStarted={() => void load()}
                      onChat={(threadId) => onChat?.(threadId, booking.creatorId)}
                    />
                    {(booking.paymentStatus || "unpaid") !== "paid" && (
                      <button
                        type="button"
                        className="apply-button"
                        style={{ marginTop: 8, width: "100%" }}
                        onClick={() => setPayBooking(booking)}
                      >
                        Pay for collaboration
                      </button>
                    )}
                    {booking.status === "accepted" && (
                      <button
                        type="button"
                        className="apply-button"
                        style={{ marginTop: 8, width: "100%" }}
                        disabled={busyId === booking.id}
                        onClick={() => void generateOtp(booking.id)}
                      >
                        {busyId === booking.id ? "Refreshing…" : "Refresh start PIN"}
                      </button>
                    )}
                    {booking.status === "in_progress" && (
                      <button
                        type="button"
                        className="apply-button"
                        style={{ marginTop: 8, width: "100%" }}
                        disabled={busyId === booking.id}
                        onClick={() => void completeBooking(booking.id)}
                      >
                        {busyId === booking.id ? "Completing…" : "Mark complete"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {!live.length && !needsPayment.length ? (
            <p className="maps-picker-hint">No active collaborations yet. Start an Instant search from Home.</p>
          ) : null}
          <h3 className="small-title">Needs attention</h3>
          <div className="task-list">
            {pending.length > 0 ? (
              <button onClick={() => setActiveTab("Applications")}>
                <span className="task-icon yellow">
                  <Icon name="clock" />
                </span>
                <p>
                  <strong>
                    {pending.length} pending request{pending.length === 1 ? "" : "s"}
                  </strong>
                  <small>Waiting for creator response</small>
                </p>
                <Icon name="chevron" />
              </button>
            ) : (
              <button onClick={() => open?.({ name: "campaign-create", role: "brand" })}>
                <span className="task-icon">
                  <Icon name="plus" />
                </span>
                <p>
                  <strong>Create a campaign</strong>
                  <small>Publish an opportunity for creators</small>
                </p>
                <Icon name="chevron" />
              </button>
            )}
          </div>
          {campaignPublished && (
            <button
              className="flow-inline-card campaign-added-card"
              onClick={() =>
                open?.({ name: "brand-campaign", role: "brand", title: "New campaign" })
              }
            >
              <span className="flow-brand-mark">TL</span>
              <p>
                <small>JUST PUBLISHED</small>
                <strong>New creator campaign</strong>
                <span>Recruiting creators now</span>
              </p>
              <Icon name="chevron" size={14} />
            </button>
          )}
          {paymentComplete && (
            <p className="campaign-paid-note">
              <Icon name="check" size={12} /> Latest creator payment completed
            </p>
          )}
        </>
      )}
      {activeTab === "Applications" && (
        <div className="flow-inline-list">
          {pending.length > 0
            ? pending.map((booking) => (
                <div className="flow-inline-card" key={booking.id}>
                  <span className="flow-brand-mark">
                    {(booking.creatorName || "CR").slice(0, 2).toUpperCase()}
                  </span>
                  <p>
                    <small>PENDING · {booking.bookingType === "instant" ? "INSTANT" : "SCHEDULED"}</small>
                    <strong>
                      {booking.creatorName || "Creator"} · {booking.deliverable}
                    </strong>
                    <span>
                      #{booking.id} · {booking.date}
                    </span>
                  </p>
                </div>
              ))
            : (
                <p className="maps-picker-hint">No pending booking requests.</p>
              )}
        </div>
      )}
      {activeTab === "Completed" && (
        <div className="flow-inline-list">
          {done.length > 0 ? (
            done.map((booking) => (
              <div className="flow-inline-card" key={booking.id}>
                <span className="flow-brand-mark">
                  {(booking.creatorName || "OK").slice(0, 2).toUpperCase()}
                </span>
                <p>
                  <small>COMPLETED</small>
                  <strong>
                    {booking.creatorName || "Creator"} · {booking.deliverable}
                  </strong>
                  <span>
                    #{booking.id}
                    {(booking.paymentStatus || "unpaid") === "paid" ? " · Paid" : " · Settlement pending"}
                  </span>
                </p>
                <div style={{ display: "grid", gap: 6, marginTop: 8, width: "100%" }}>
                  {(booking.paymentStatus || "unpaid") !== "paid" ? (
                    <button type="button" className="apply-button" onClick={() => setPayBooking(booking)}>
                      Settle payment
                    </button>
                  ) : null}
                  <button type="button" className="apply-button" onClick={() => setReviewBooking(booking)}>
                    Leave review
                  </button>
                </div>
              </div>
            ))
          ) : (
            <p className="maps-picker-hint">No completed collaborations yet.</p>
          )}
        </div>
      )}
      {payBooking ? (
        <PaymentCheckout
          booking={payBooking}
          onClose={() => setPayBooking(null)}
          onPaid={(updated) => {
            setPayBooking(null);
            setBookings((list) => list.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
            void load();
          }}
        />
      ) : null}
      {reviewBooking ? (
        <ReviewSheet
          booking={reviewBooking}
          onClose={() => setReviewBooking(null)}
          onDone={() => setReviewBooking(null)}
        />
      ) : null}
    </div>
  );
}
