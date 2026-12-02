import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import type { InboxMessage } from "../../types";

type InboxTab = "all" | "unread" | "campaigns";

const TAB_LABELS: Record<InboxTab, string> = {
  all: "All chats",
  unread: "Unread",
  campaigns: "Campaigns",
};

function contactName(msg: InboxMessage) {
  return msg.creatorName || msg.campaign || "Brand";
}

function Avatar({ msg, size, image }: { msg: InboxMessage; size: "lg" | "md"; image?: string }) {
  const name = contactName(msg);
  const src = image || msg.creatorImage;
  return (
    <span className={`inbox-v2-avatar ${size}`}>
      {src ? (
        <img src={src} alt="" />
      ) : (
        <b aria-hidden="true">{name.slice(0, 1).toUpperCase()}</b>
      )}
      {msg.unread > 0 && <i aria-label="Unread" />}
    </span>
  );
}

/** Shared light inbox ("Let's Stay Connected") used by both the creator and brand apps. */
export function InboxV2({
  className = "",
  onBack,
  canOpen,
  onOpen,
  imageFor,
  emptyText,
}: {
  className?: string;
  /** Shows a back button when given. */
  onBack?: () => void;
  /** Whether a conversation can be opened (e.g. it has a chat thread). */
  canOpen: (msg: InboxMessage) => boolean;
  onOpen: (msg: InboxMessage) => void;
  /** Better photo for a conversation, when the app knows one. */
  imageFor?: (msg: InboxMessage) => string | undefined;
  emptyText: string;
}) {
  const [tab, setTab] = useState<InboxTab>("all");
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    api
      .listMessages("all")
      .then((data) => {
        if (!alive) return;
        setMessages(data.messages || []);
        setUnreadCount(data.unreadCount || 0);
      })
      .catch(() => {})
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMenuOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const filtered = messages.filter((msg) => {
    if (tab === "unread" && msg.unread <= 0) return false;
    if (tab === "campaigns" && msg.category !== "campaigns") return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return `${msg.campaign} ${msg.creatorName} ${msg.preview}`.toLowerCase().includes(q);
  });

  // One circle per person, most recent conversation first.
  const contacts = useMemo(() => {
    const seen = new Map<string, InboxMessage>();
    for (const msg of messages) {
      const key = contactName(msg).trim().toLowerCase();
      if (!seen.has(key)) seen.set(key, msg);
    }
    return [...seen.values()];
  }, [messages]);

  // A person with a chat opens it; otherwise their messages are filtered in the list.
  const openContact = (msg: InboxMessage) => {
    const openable = messages.find(
      (m) => canOpen(m) && contactName(m).trim().toLowerCase() === contactName(msg).trim().toLowerCase(),
    );
    if (openable) open(openable);
    else setQuery(contactName(msg));
  };

  const open = (msg: InboxMessage) => {
    if (!canOpen(msg)) return;
    if (msg.unread > 0) {
      void api
        .markMessageRead(msg.id)
        .then(() => {
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, unread: 0 } : m)));
          setUnreadCount((c) => Math.max(0, c - msg.unread));
        })
        .catch(() => {});
    }
    onOpen(msg);
  };

  return (
    <div className={`screen inbox-v2 ${className}`}>
      <header className="inbox-v2-hero">
        <StatusBar />
        <div className="inbox-v2-toolbar">
          {onBack && (
            <button className="inbox-v2-icon" type="button" onClick={onBack} aria-label="Back">
              <Icon name="chevron" size={17} />
            </button>
          )}
          <label className="inbox-v2-search">
            <Icon name="search" size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              aria-label="Search chats"
            />
          </label>
          <div className="inbox-v2-filter" ref={menuRef}>
            <button
              className={`inbox-v2-icon chevron-down ${menuOpen ? "open" : ""}`}
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Filter: ${TAB_LABELS[tab]}`}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Icon name="chevron" size={17} />
              {tab !== "all" && <i aria-hidden="true" />}
            </button>
            {menuOpen && (
              <div className="inbox-v2-menu" role="menu">
                {(Object.keys(TAB_LABELS) as InboxTab[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={tab === key}
                    className={tab === key ? "active" : ""}
                    onClick={() => {
                      setTab(key);
                      setMenuOpen(false);
                    }}
                  >
                    {TAB_LABELS[key]}
                    {key === "unread" && unreadCount > 0 && <span>{unreadCount}</span>}
                    {tab === key && <Icon name="check" size={13} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <h1>
          Let’s Stay
          <br />
          Connected
        </h1>

        {contacts.length > 0 && (
          <div className="inbox-v2-people" role="list" aria-label="Recent people">
            {contacts.map((msg) => (
              <button key={msg.id} type="button" role="listitem" onClick={() => openContact(msg)}>
                <Avatar msg={msg} size="lg" image={imageFor?.(msg)} />
                <small>{contactName(msg).split(" ")[0]}</small>
              </button>
            ))}
          </div>
        )}
      </header>

      <div className="inbox-v2-list">
        {tab !== "all" && (
          <p className="inbox-v2-filter-note">
            Showing {TAB_LABELS[tab].toLowerCase()}
            <button type="button" onClick={() => setTab("all")}>
              Show all
            </button>
          </p>
        )}
        {filtered.map((msg) => (
          <button
            className={`inbox-v2-row ${msg.unread > 0 ? "is-unread" : ""}`}
            type="button"
            key={msg.id}
            onClick={() => open(msg)}
          >
            <Avatar msg={msg} size="md" image={imageFor?.(msg)} />
            <span className="inbox-v2-copy">
              <span className="inbox-v2-line">
                <strong>{contactName(msg)}</strong>
                <time>{msg.time}</time>
              </span>
              <span className="inbox-v2-line">
                <p>{msg.preview}</p>
                {msg.unread > 0 && <b>{msg.unread}</b>}
              </span>
              {msg.campaign && msg.campaign !== contactName(msg) && <small>{msg.campaign}</small>}
            </span>
          </button>
        ))}
        {loaded && !filtered.length && (
          <div className="inbox-v2-empty">
            <h3>{query ? "No chats match that search" : "No messages yet"}</h3>
            <p>
              {query ? "Try a name, campaign or a word from the message." : emptyText}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
