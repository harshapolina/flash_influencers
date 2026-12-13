import { useEffect, useState } from "react";
import { BookingTrackScreen } from "./BookingTrackScreen";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useAppStore } from "../../store/AppStore";
import { CreateCampaignSheet } from "../../components/sheets/CreateCampaignSheet";
import { StatusBar } from "../../components/ui/StatusBar";
import { BookingDetailSheet, STATUS_LABEL } from "../bookings/BookingDetailSheet";
import type { AppFlow, Booking } from "../../types";
import { EmptyArt, HeaderArt } from "../creator/creatorArt";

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
  const { refreshBookings } = useAppStore();

  const [activeTab, setActiveTab] = useState<CampaignTab>("Active");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(trackBookingId);

  useEffect(() => {
    if (!trackBookingId) return;
    setTrackingId(trackBookingId);
    onTrackOpened?.();
  }, [trackBookingId, onTrackOpened]);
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
  const live = bookings.filter((b) => ["accepted", "in_progress", "delivered", "disputed"].includes(b.status));
  const done = bookings.filter((b) => ["completed", "cancelled", "refunded", "expired", "rejected", "declined", "filled"].includes(b.status));

  // Real to-dos from the brand's own bookings.
  const attention = [
    ...bookings
      .filter((b) => b.status === "delivered")
      .map((booking) => ({ booking, title: "Content ready to review", icon: "camera" as const, tone: "" })),
    ...bookings
      .filter((b) => b.status === "disputed")
      .map((booking) => ({ booking, title: "Issue under review", icon: "shield" as const, tone: "yellow" })),
    ...pending
      .filter((b) => b.offers?.some((o) => o.status === "open" && o.by === "creator"))
      .map((booking) => ({ booking, title: "Creator sent a counter offer", icon: "message" as const, tone: "yellow" })),
  ].slice(0, 4);

  const actionLabel = (b: Booking) =>
    b.status === "accepted" ? "Start OTP" : b.status === "delivered" ? "Review" : b.status === "disputed" ? "Issue" : "Details";

  return (
    <div className="screen simple-screen brand-campaigns-screen sky-page">
      {trackingId && <BookingTrackScreen bookingId={trackingId} onClose={() => setTrackingId(null)} />}
      <StatusBar />
      <HeaderArt variant="work" />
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
            {tab === "Applications" ? "Requests" : tab === "Completed" ? "Done" : tab}
            {tab === "Active" && live.length > 0 && <span>{live.length}</span>}
            {tab === "Applications" && pending.length > 0 && <span>{pending.length}</span>}
            {tab === "Completed" && done.length > 0 && <span>{done.length}</span>}
          </button>
        ))}
      </div>

      {activeTab === "Active" && (
        <div className="brand-campaigns-panel">
          {live.length === 0 && (
            <div className="real-empty">
              <EmptyArt kind="briefcase" size={110} />
              <Icon name="briefcase" size={18} />
              <p>
                <strong>No live bookings</strong>
                <small>Accepted bookings show here</small>
              </p>
            </div>
          )}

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
                          {STATUS_LABEL[booking.status].toUpperCase()}
                        </small>
                        <strong>
                          {booking.creatorName || "Creator"} · {booking.deliverable}
                        </strong>
                        <span>
                          #{booking.id} · {booking.date}
                          {booking.time ? ` · ${booking.time}` : ""}
                        </span>
                      </div>
                      <button
                        type="button"
                        className={`brand-booking-btn ${booking.status === "delivered" ? "complete" : ""}`}
                        onClick={() => setDetailId(booking.id)}
                      >
                        {actionLabel(booking)}
                      </button>
                      {(booking.status === "accepted" || booking.status === "in_progress") && (
                        <button
                          type="button"
                          className="brand-booking-btn track"
                          onClick={() => setTrackingId(booking.id)}
                          aria-label={`Track ${booking.creatorName || "creator"}`}
                        >
                          <Icon name="pin" size={13} /> Track
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}

          {attention.length > 0 && (
            <>
              <div className="brand-section-head">
                <h3 className="small-title">Needs attention</h3>
              </div>
              <div className="task-list brand-task-list">
                {attention.map((item) => (
                  <button type="button" key={item.booking.id} onClick={() => setDetailId(item.booking.id)}>
                    <span className={`task-icon ${item.tone}`}>
                      <Icon name={item.icon} size={16} />
                    </span>
                    <p>
                      <strong>{item.title}</strong>
                      <small>
                        {item.booking.creatorName || "Creator"} · {item.booking.deliverable}
                      </small>
                    </p>
                    <Icon name="chevron" size={15} />
                  </button>
                ))}
              </div>
            </>
          )}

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
            <h3 className="small-title">Requests</h3>
            {pending.length > 3 && (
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
                  <button
                    type="button"
                    className="brand-booking-card as-button compact"
                    key={booking.id}
                    onClick={() => setDetailId(booking.id)}
                  >
                    <div className="brand-booking-top">
                      <span className="brand-booking-mark">
                        {(booking.creatorName || "CR").slice(0, 2).toUpperCase()}
                      </span>
                      <div className="brand-booking-copy">
                        <small>
                          {(booking.offers?.length ? "NEGOTIATING" : "PENDING")} ·{" "}
                          {booking.bookingType === "instant" ? "INSTANT" : "SCHEDULED"}
                        </small>
                        <strong>
                          {booking.creatorName || "Creator"} · {booking.deliverable}
                        </strong>
                        <span>
                          #{booking.id} · {booking.date}
                        </span>
                      </div>
                      <Icon name="chevron" size={15} />
                    </div>
                  </button>
                ))
              : (
                  <div className="real-empty">
                    <EmptyArt kind="clock" size={110} />
                    <Icon name="user" size={18} />
                    <p>
                      <strong>No requests waiting</strong>
                      <small>Requests waiting on a reply</small>
                    </p>
                  </div>
                )}
          </div>
        </div>
      )}

      {activeTab === "Completed" && (
        <div className="brand-campaigns-panel">
          <div className="brand-section-head">
            <h3 className="small-title">Completed</h3>
            {done.length > 3 && (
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
                  <button
                    type="button"
                    className="brand-booking-card as-button compact"
                    key={booking.id}
                    onClick={() => setDetailId(booking.id)}
                  >
                    <div className="brand-booking-top">
                      <span className="brand-booking-mark">
                        {(booking.creatorName || "OK").slice(0, 2).toUpperCase()}
                      </span>
                      <div className="brand-booking-copy">
                        <small>{STATUS_LABEL[booking.status].toUpperCase()}</small>
                        <strong>
                          {booking.creatorName || "Creator"} · {booking.deliverable}
                        </strong>
                        <span>#{booking.id}</span>
                      </div>
                      <Icon name="chevron" size={15} />
                    </div>
                  </button>
                ))
              : (
                  <div className="real-empty">
                    <EmptyArt kind="check" size={110} />
                    <Icon name="check" size={18} />
                    <p>
                      <strong>Nothing completed yet</strong>
                      <small>Paid and finished bookings</small>
                    </p>
                  </div>
                )}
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
      {detailId && (
        <BookingDetailSheet
          bookingId={detailId}
          role="brand"
          onClose={() => {
            setDetailId(null);
            void load();
            void refreshBookings();
          }}
          onChanged={(next) => setBookings((list) => list.map((b) => (b.id === next.id ? next : b)))}
        />
      )}
    </div>
  );
}
