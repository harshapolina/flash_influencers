import { useEffect, useState } from "react";
import { BookingTrackScreen } from "./BookingTrackScreen";
import { creators } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useAppStore } from "../../store/AppStore";
import { CreateCampaignSheet } from "../../components/sheets/CreateCampaignSheet";
import { StatusBar } from "../../components/ui/StatusBar";
import type { AppFlow, Booking } from "../../types";

type CampaignTab = "Active" | "Applications" | "Completed";

export function CampaignScreen({
  onOpen,
  onOpenFlow,
  campaignPublished = false,
  paymentComplete = false,
  onPublishCampaign,
  trackBookingId = null,
  onTrackOpened,
}: {
  /** Open live tracking for this booking right away (e.g. from a notification). */
  trackBookingId?: string | null;
  onTrackOpened?: () => void;
  onOpen?: (flow: AppFlow) => void;
  onOpenFlow?: (flow: AppFlow) => void;
  campaignPublished?: boolean;
  paymentComplete?: boolean;
  onOpenExplore?: () => void;
  initialTab?: "active" | "applications" | "completed";
  onPublishCampaign?: (payload: {
    title: string;
    deliverables: string;
    pay?: string;
  }) => void | Promise<void>;
}) {
  const open = onOpen || onOpenFlow;
  const { issueBookingStartOtp, updateBookingStatus, refreshBookings } = useAppStore();

  const [activeTab, setActiveTab] = useState<CampaignTab>("Active");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [otpById, setOtpById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(trackBookingId);

  useEffect(() => {
    if (!trackBookingId) return;
    setTrackingId(trackBookingId);
    onTrackOpened?.();
  }, [trackBookingId, onTrackOpened]);
  const [error, setError] = useState("");
  const [showAllLive, setShowAllLive] = useState(false);
  const [showAllApps, setShowAllApps] = useState(false);
  const [showAllDone, setShowAllDone] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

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
  const live = bookings.filter((b) => b.status === "accepted" || b.status === "in_progress");
  const done = bookings.filter((b) => b.status === "completed");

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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete booking");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="screen simple-screen brand-campaigns-screen sky-page">
      {trackingId && <BookingTrackScreen bookingId={trackingId} onClose={() => setTrackingId(null)} />}
      <StatusBar />
      <header className="simple-head brand-campaigns-head">
        <div>
          <small>YOUR WORK</small>
          <h1>Campaigns</h1>
        </div>
        <button
          type="button"
          className="round-button"
          onClick={() => setCreateOpen(true)}
          aria-label="Create campaign"
        >
          <Icon name="plus" size={18} />
        </button>
      </header>

      <div className="campaign-tabs brand-campaign-tabs">
        {(["Active", "Applications", "Completed"] as const).map((tab) => (
          <button
            type="button"
            className={activeTab === tab ? "active" : ""}
            onClick={() => setActiveTab(tab)}
            key={tab}
          >
            {tab}
            {tab === "Active" && <span>{(campaignPublished ? 5 : 4) + live.length}</span>}
            {tab === "Applications" && pending.length > 0 && <span>{pending.length}</span>}
            {tab === "Completed" && done.length > 0 && <span>{done.length}</span>}
          </button>
        ))}
      </div>

      {error ? <p className="booking-error brand-campaign-error">{error}</p> : null}

      {activeTab === "Active" && (
        <div className="brand-campaigns-panel">
          <div className="active-campaign">
            <div className="campaign-cover">
              <div>
                <span>THE LOOM</span>
                <h2>
                  Summer
                  <br />
                  in colour.
                </h2>
              </div>
              <span className="status-chip">IN PROGRESS</span>
            </div>
            <div className="campaign-body">
              <div>
                <strong>Summer Edit 2025</strong>
                <span>6 of 8 creators confirmed</span>
              </div>
              <button
                type="button"
                onClick={() => open?.({ name: "brand-campaign", role: "brand" })}
                aria-label="Open campaign"
              >
                <Icon name="chevron" size={16} />
              </button>
              <div className="progress">
                <span style={{ width: "72%" }} />
              </div>
              <footer>
                <span>
                  <Icon name="calendar" size={14} /> Due 28 Jun
                </span>
                <span>
                  <Icon name="camera" size={14} /> 12 deliverables
                </span>
              </footer>
            </div>
          </div>

          {live.length > 0 && (
            <>
              <div className="brand-section-head">
                <h3 className="small-title">Live bookings</h3>
                {live.length > 2 && (
                  <button
                    type="button"
                    className="brand-view-all"
                    onClick={() => setShowAllLive((v) => !v)}
                  >
                    {showAllLive ? "Show less" : "View all"}
                    <Icon name="arrow" size={13} />
                  </button>
                )}
              </div>
              <div className={`brand-booking-list ${showAllLive ? "" : "is-compact"}`}>
                {(showAllLive ? live : live.slice(0, 2)).map((booking) => (
                  <article className="brand-booking-card compact inline-action" key={booking.id}>
                    <div className="brand-booking-top">
                      <span className="brand-booking-mark">
                        {(booking.creatorName || "CR").slice(0, 2).toUpperCase()}
                      </span>
                      <div className="brand-booking-copy">
                        <small>
                          {booking.bookingType === "instant" ? "INSTANT" : "SCHEDULED"} ·{" "}
                          {booking.status === "in_progress" ? "IN PROGRESS" : "ACCEPTED"}
                        </small>
                        <strong>
                          {booking.creatorName || "Creator"} · {booking.deliverable}
                        </strong>
                        <span>
                          #{booking.id} · {booking.date}
                          {booking.time ? ` · ${booking.time}` : ""}
                          {otpById[booking.id] ? ` · OTP ${otpById[booking.id]}` : ""}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="brand-booking-btn track"
                        onClick={() => setTrackingId(booking.id)}
                        aria-label={`Track ${booking.creatorName || "creator"}`}
                      >
                        <Icon name="pin" size={13} /> Track
                      </button>
                      {booking.status === "accepted" && (
                        <button
                          type="button"
                          className="brand-booking-btn"
                          disabled={busyId === booking.id}
                          onClick={() => void generateOtp(booking.id)}
                        >
                          {busyId === booking.id ? "…" : "Start OTP"}
                        </button>
                      )}
                      {booking.status === "in_progress" && (
                        <button
                          type="button"
                          className="brand-booking-btn complete"
                          disabled={busyId === booking.id}
                          onClick={() => void completeBooking(booking.id)}
                        >
                          {busyId === booking.id ? "…" : "Complete"}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}

          <div className="brand-section-head">
            <h3 className="small-title">Needs attention</h3>
            <button
              type="button"
              className="brand-view-all"
              onClick={() => open?.({ name: "submissions", role: "brand" })}
            >
              View all
              <Icon name="arrow" size={13} />
            </button>
          </div>
          <div className="task-list brand-task-list">
            <button type="button" onClick={() => open?.({ name: "submissions", role: "brand" })}>
              <span className="task-icon">
                <Icon name="camera" size={16} />
              </span>
              <p>
                <strong>3 submissions to review</strong>
                <small>Summer Edit 2025</small>
              </p>
              <Icon name="chevron" size={15} />
            </button>
            <button type="button" onClick={() => open?.({ name: "applications", role: "brand" })}>
              <span className="task-icon yellow">
                <Icon name="clock" size={16} />
              </span>
              <p>
                <strong>2 responses expiring soon</strong>
                <small>Monsoon Stories</small>
              </p>
              <Icon name="chevron" size={15} />
            </button>
          </div>

          {campaignPublished && (
            <button
              type="button"
              className="brand-booking-card as-button"
              onClick={() =>
                open?.({ name: "brand-campaign", role: "brand", title: "New campaign" })
              }
            >
              <div className="brand-booking-top">
                <span className="brand-booking-mark">TL</span>
                <div className="brand-booking-copy">
                  <small>JUST PUBLISHED</small>
                  <strong>New creator campaign</strong>
                  <span>Recruiting creators now</span>
                </div>
                <Icon name="chevron" size={15} />
              </div>
            </button>
          )}

          {paymentComplete && (
            <p className="campaign-paid-note">
              <Icon name="check" size={12} /> Latest creator payment completed
            </p>
          )}
        </div>
      )}

      {activeTab === "Applications" && (
        <div className="brand-campaigns-panel">
          <div className="brand-section-head">
            <h3 className="small-title">Applications</h3>
            {(pending.length > 3 || (!pending.length && creators.length > 3)) && (
              <button
                type="button"
                className="brand-view-all"
                onClick={() => setShowAllApps((v) => !v)}
              >
                {showAllApps ? "Show less" : "View all"}
                <Icon name="arrow" size={13} />
              </button>
            )}
          </div>
          <div className="brand-booking-list is-compact">
            {pending.length > 0
              ? (showAllApps ? pending : pending.slice(0, 3)).map((booking) => (
                  <article className="brand-booking-card compact" key={booking.id}>
                    <div className="brand-booking-top">
                      <span className="brand-booking-mark">
                        {(booking.creatorName || "CR").slice(0, 2).toUpperCase()}
                      </span>
                      <div className="brand-booking-copy">
                        <small>
                          PENDING · {booking.bookingType === "instant" ? "INSTANT" : "SCHEDULED"}
                        </small>
                        <strong>
                          {booking.creatorName || "Creator"} · {booking.deliverable}
                        </strong>
                        <span>
                          #{booking.id} · {booking.date}
                        </span>
                      </div>
                    </div>
                  </article>
                ))
              : (showAllApps ? creators.slice(0, 6) : creators.slice(0, 3)).map((creator) => (
                  <button
                    type="button"
                    className="brand-booking-card as-button compact"
                    onClick={() =>
                      open?.({ name: "applications", role: "brand", context: creator.name })
                    }
                    key={creator.id}
                  >
                    <div className="brand-booking-top">
                      <img className="brand-booking-avatar" src={creator.image} alt={creator.name} />
                      <div className="brand-booking-copy">
                        <small>{creator.match}% MATCH</small>
                        <strong>{creator.name}</strong>
                        <span>
                          {creator.niche} · {creator.price}
                        </span>
                      </div>
                      <Icon name="chevron" size={15} />
                    </div>
                  </button>
                ))}
          </div>
        </div>
      )}

      {activeTab === "Completed" && (
        <div className="brand-campaigns-panel">
          <div className="brand-section-head">
            <h3 className="small-title">Completed</h3>
            {(done.length > 3 || done.length === 0) && (
              <button
                type="button"
                className="brand-view-all"
                onClick={() => setShowAllDone((v) => !v)}
              >
                {showAllDone ? "Show less" : "View all"}
                <Icon name="arrow" size={13} />
              </button>
            )}
          </div>
          <div className="brand-booking-list is-compact">
            {done.length > 0
              ? (showAllDone ? done : done.slice(0, 3)).map((booking) => (
                  <article className="brand-booking-card compact" key={booking.id}>
                    <div className="brand-booking-top">
                      <span className="brand-booking-mark">
                        {(booking.creatorName || "OK").slice(0, 2).toUpperCase()}
                      </span>
                      <div className="brand-booking-copy">
                        <small>COMPLETED</small>
                        <strong>
                          {booking.creatorName || "Creator"} · {booking.deliverable}
                        </strong>
                        <span>#{booking.id}</span>
                      </div>
                    </div>
                  </article>
                ))
              : (showAllDone
                  ? ["Festive Stories", "Winter Essentials", "City Pop-up", "Launch Reels"]
                  : ["Festive Stories", "Winter Essentials"]
                ).map((title, index) => (
                  <button
                    type="button"
                    className="brand-booking-card as-button compact"
                    onClick={() => open?.({ name: "brand-analytics", role: "brand", title })}
                    key={title}
                  >
                    <div className="brand-booking-top">
                      <span className="brand-booking-mark">
                        {title
                          .split(" ")
                          .map((part) => part[0])
                          .join("")
                          .slice(0, 2)}
                      </span>
                      <div className="brand-booking-copy">
                        <small>COMPLETED</small>
                        <strong>{title}</strong>
                        <span>{index % 2 ? "2.4M reach" : "3.8M reach"} · View report</span>
                      </div>
                      <Icon name="chevron" size={15} />
                    </div>
                  </button>
                ))}
          </div>
        </div>
      )}

      {createOpen && (
        <CreateCampaignSheet
          onClose={() => setCreateOpen(false)}
          onPublish={async (payload) => {
            if (onPublishCampaign) {
              await onPublishCampaign(payload);
            } else {
              await api.createCampaign({
                title: payload.title,
                deliverables: payload.deliverables,
                type: "Instagram Reel",
                pay: payload.pay || "₹80,000",
              });
            }
          }}
        />
      )}
    </div>
  );
}
