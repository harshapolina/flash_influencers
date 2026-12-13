import { useEffect, useState } from "react";
import { HeaderArt, EmptyArt } from "../creator/creatorArt";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import { useAppStore } from "../../store/AppStore";
import type { Booking, IconName, InboxMessage } from "../../types";

type Note = {
  id: string;
  title: string;
  body: string;
  time: string;
  kind: "booking" | "chat";
  icon: IconName;
  unread: number;
  threadId?: string;
  booking?: Booking;
};

const BOOKING_LINE: Partial<Record<Booking["status"], [string, IconName]>> = {
  pending: ["Waiting for a reply", "clock"],
  accepted: ["Accepted your booking", "check"],
  in_progress: ["Shoot in progress", "camera"],
  delivered: ["Content delivered · review it", "camera"],
  completed: ["Completed and paid", "wallet"],
  declined: ["Declined", "close"],
  rejected: ["Declined", "close"],
  expired: ["Request expired", "clock"],
  cancelled: ["Cancelled", "close"],
  disputed: ["Issue reported", "shield"],
  refunded: ["Refunded", "wallet"],
};

const ago = (iso?: string) => {
  if (!iso) return "";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(mins) || mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
};

/** Brand notifications in the creator layout: real booking updates and chat replies. */
export function BrandNotifications({
  onBack,
  onOpenBooking,
  onOpenThread,
}: {
  onBack: () => void;
  onOpenBooking: (booking: Booking) => void;
  onOpenThread: (msg: InboxMessage) => void;
}) {
  const { state } = useAppStore();
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [tab, setTab] = useState<"all" | "bookings" | "chats">("all");
  const [unreadOnly, setUnreadOnly] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .listMessages("all")
      .then((inbox) => alive && setMessages(inbox.messages || []))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const bookingNotes: Note[] = [...(state.bookings || [])]
    .sort((a, b) => (b.completedAt || b.startedAt || b.createdAt).localeCompare(a.completedAt || a.startedAt || a.createdAt))
    .map((b) => {
      const [line, icon] = BOOKING_LINE[b.status] || [b.status, "briefcase"];
      return {
        id: `booking-${b.id}`,
        title: b.creatorName || "Creator",
        body: `${b.deliverable} · ${line}`,
        time: ago(b.completedAt || b.startedAt || b.createdAt),
        kind: "booking",
        icon,
        unread: ["accepted", "delivered"].includes(b.status) ? 1 : 0,
        booking: b,
      };
    });

  const chatNotes: Note[] = messages.map((m) => ({
    id: m.id,
    title: m.creatorName || m.campaign || "Chat",
    body: m.preview,
    time: m.time,
    kind: "chat",
    icon: "message",
    unread: Number(m.unread) || 0,
    threadId: m.threadId,
  }));

  let list = tab === "bookings" ? bookingNotes : tab === "chats" ? chatNotes : [...bookingNotes, ...chatNotes];
  if (unreadOnly) list = list.filter((n) => n.unread > 0);

  const open = (note: Note) => {
    if (note.kind === "booking" && note.booking) return onOpenBooking(note.booking);
    const msg = messages.find((m) => m.id === note.id);
    if (!msg) return;
    if (note.unread) {
      void api.markMessageRead(msg.id).catch(() => {});
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, unread: 0 } : m)));
    }
    onOpenThread(msg);
  };

  return (
    <div className="screen creator-overlay-screen creator-notifications-screen">
      <StatusBar />
      <HeaderArt variant="notifications" />
      <header className="creator-overlay-head">
        <button className="round-button work-back-btn" type="button" onClick={onBack} aria-label="Back">
          <Icon name="back" size={18} />
        </button>
        <div>
          <small>UPDATES</small>
          <h1>Notifications</h1>
        </div>
        <button
          className={`round-button ${unreadOnly ? "active" : ""}`}
          type="button"
          aria-label={unreadOnly ? "Show all" : "Show unread"}
          onClick={() => setUnreadOnly((v) => !v)}
        >
          <Icon name="filter" size={17} />
        </button>
      </header>
      <div className="pills creator-pills creator-notif-pills">
        {(
          [
            ["all", "All"],
            ["bookings", "Bookings"],
            ["chats", "Chats"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="creator-notif-list">
        {list.map((note) => (
          <button
            key={note.id}
            type="button"
            className={`creator-notif-row ${note.unread ? "is-unread" : ""}`}
            onClick={() => open(note)}
          >
            <span className={`notif-icon ${note.kind === "booking" ? "campaign" : "payout"}`}>
              <Icon name={note.icon} size={16} />
            </span>
            <div className="notif-copy">
              <strong>{note.title}</strong>
              <p>{note.body}</p>
              <small>{note.time || "Just now"}</small>
            </div>
            {note.kind === "chat" && note.unread > 0 ? <b>{note.unread}</b> : <Icon name="chevron" size={14} />}
          </button>
        ))}
        {!list.length && (
          <div className="empty-inline creator-notif-empty">
            <EmptyArt kind="bell" />
            <h3>You’re all caught up</h3>
            <p>Bookings and replies land here</p>
          </div>
        )}
      </div>
    </div>
  );
}
