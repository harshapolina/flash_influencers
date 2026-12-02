import { useEffect, useMemo, useState } from "react";
import { creators } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useAppStore } from "../../store/AppStore";
import { StatusBar } from "../../components/ui/StatusBar";
import { useChat } from "../chat/ChatProvider";
import type { AppFlow, Creator, InboxMessage } from "../../types";

type InboxTab = "all" | "unread" | "campaigns";

export function InboxScreen({
  initialCreatorId = null,
}: {
  initialCreatorId?: number | null;
  onCloseChat?: () => void;
  onOpen?: (flow: AppFlow) => void;
} = {}) {
  const { state } = useAppStore();
  const { openChat } = useChat();
  const creatorPool = state.creatorsCache.length ? state.creatorsCache : creators;
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<InboxTab>("all");
  const [apiMessages, setApiMessages] = useState<InboxMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (initialCreatorId) {
      openChat({ peerCreatorId: initialCreatorId, campaign: "Direct message" });
    }
  }, [initialCreatorId, openChat]);

  useEffect(() => {
    let alive = true;
    api
      .listMessages("all")
      .then((data) => {
        if (!alive) return;
        setApiMessages(data.messages || []);
        setUnreadCount(data.unreadCount || 0);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const source = apiMessages;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return source.filter((msg) => {
      if (tab === "unread" && msg.unread <= 0) return false;
      if (tab === "campaigns" && msg.category !== "campaigns") return false;
      if (!q) return true;
      return `${msg.campaign} ${msg.creatorName} ${msg.preview}`.toLowerCase().includes(q);
    });
  }, [source, tab, query]);

  const resolveCreator = (msg: InboxMessage): Creator => {
    const resolvedId = msg.creatorId ?? 0;
    return (
      creatorPool.find((c) => c.id === resolvedId) ||
      ({
        id: resolvedId,
        name: msg.creatorName || "Creator",
        image: msg.creatorImage || "",
        handle: "",
        city: "",
        niche: "",
        followers: "",
        followersCount: 0,
        engagement: "",
        views: "",
        price: "",
        priceValue: 0,
        match: 0,
        available: true,
        category: "influencer" as const,
        tags: [],
      } satisfies Creator)
    );
  };

  return (
    <div className="screen simple-screen brand-inbox-screen">
      <StatusBar />
      <header className="simple-head brand-inbox-head">
        <div>
          <small>CONVERSATIONS</small>
          <h1>Inbox</h1>
        </div>
        <button
          type="button"
          className={`round-button ${searchOpen ? "active" : ""}`}
          onClick={() => setSearchOpen((open) => !open)}
          aria-label="Search conversations"
        >
          <Icon name="search" size={17} />
        </button>
      </header>

      {searchOpen && (
        <div className="mobile-search brand-inbox-search">
          <Icon name="search" size={17} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations"
          />
        </div>
      )}

      <div className="pills brand-inbox-pills">
        <button type="button" className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>
          All
        </button>
        <button
          type="button"
          className={tab === "unread" ? "active" : ""}
          onClick={() => setTab("unread")}
        >
          Unread
          {unreadCount > 0 && <span>{unreadCount}</span>}
        </button>
        <button
          type="button"
          className={tab === "campaigns" ? "active" : ""}
          onClick={() => setTab("campaigns")}
        >
          Campaigns
        </button>
      </div>

      <div className="messages brand-inbox-messages">
        {filtered.map((msg) => {
          const creator = resolveCreator(msg);
          return (
            <button
              className={`message-row ${msg.unread > 0 ? "is-unread" : ""}`}
              key={msg.id}
              type="button"
              onClick={() => {
                if (msg.unread > 0) {
                  void api.markMessageRead(msg.id).then(() => {
                    setApiMessages((prev) =>
                      prev.map((item) => (item.id === msg.id ? { ...item, unread: 0 } : item)),
                    );
                    setUnreadCount((count) => Math.max(0, count - msg.unread));
                  });
                }
                openChat({
                  threadId: msg.threadId,
                  peerCreatorId: msg.threadId ? undefined : msg.creatorId || creator.id,
                  campaign: msg.campaign,
                });
              }}
            >
              <div className="message-avatar">
                <img src={creator.image || msg.creatorImage || ""} alt="" />
                {msg.unread > 0 && <i />}
              </div>
              <div className="message-copy">
                <strong>{msg.creatorName || creator.name}</strong>
                <p>{msg.preview}</p>
                <small>{msg.campaign}</small>
              </div>
              <div className="message-meta">
                <span>{msg.time}</span>
                {msg.unread > 0 && <b>{msg.unread}</b>}
              </div>
            </button>
          );
        })}
        {!filtered.length && (
          <div className="brand-inbox-empty">
            <h3>No conversations</h3>
            <p>When creators reply to bookings or campaigns, threads show up here.</p>
          </div>
        )}
      </div>
    </div>
  );
}
