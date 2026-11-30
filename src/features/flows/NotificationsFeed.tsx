import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { AppNotification, IconName } from "../../types";

function iconFor(n: AppNotification): IconName {
  const t = `${n.title} ${n.body}`.toLowerCase();
  if (t.includes("pin") || t.includes("otp") || t.includes("started")) return "check";
  if (t.includes("en route") || t.includes("arriving") || t.includes("location")) return "pin";
  if (t.includes("declined") || t.includes("rejected")) return "close";
  if (t.includes("payment") || t.includes("₹")) return "wallet";
  return "bell";
}

export function NotificationsFeed({
  notificationsRead,
  onMarkNotificationsRead,
}: {
  notificationsRead: boolean;
  onMarkNotificationsRead: () => void;
}) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [opened, setOpened] = useState(false);

  const load = async () => {
    try {
      const data = await api.listNotifications();
      setItems(data.notifications);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(id);
  }, []);

  const unreadOnly = selected.includes("Unread only");
  const visible = unreadOnly
    ? items.filter((n) => n.unread && !notificationsRead)
    : items;

  return (
    <>
      <div className="flow-heading split">
        <div>
          <span>ACTIVITY</span>
          <h1>Stay in the loop.</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            onMarkNotificationsRead();
            void api.markNotificationsRead().catch(() => {});
            setItems((prev) => prev.map((n) => ({ ...n, unread: false })));
          }}
        >
          Mark all read
        </button>
      </div>
      <div className="flow-segment">
        <button
          type="button"
          className={unreadOnly ? "" : "active"}
          onClick={() => setSelected([])}
        >
          All
        </button>
        <button
          type="button"
          className={unreadOnly ? "active" : ""}
          onClick={() => setSelected(["Unread only"])}
        >
          Unread
        </button>
      </div>
      <div className="notification-feed">
        {loading ? <p className="flow-empty">Loading…</p> : null}
        {!loading && !visible.length ? (
          <p className="flow-empty">No booking updates yet. Accepts, PIN, and live tracking appear here.</p>
        ) : null}
        {visible.map((n) => (
          <button
            type="button"
            className={notificationsRead || !n.unread ? "" : "unread"}
            onClick={() => setOpened(true)}
            key={n.id}
          >
            <span>
              <Icon name={iconFor(n)} size={16} />
            </span>
            <p>
              <strong>{n.title}</strong>
              <small>
                {n.body}
                {n.time ? ` · ${n.time}` : ""}
              </small>
            </p>
            <Icon name="chevron" size={13} />
          </button>
        ))}
      </div>
      {opened ? <div className="flow-toast">Notification opened</div> : null}
    </>
  );
}
