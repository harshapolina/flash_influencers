import { useEffect, useMemo, useState } from "react";
import { creators } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useAppStore } from "../../store/AppStore";
import { StatusBar } from "../../components/ui/StatusBar";
import type { AppFlow, Creator, InboxMessage } from "../../types";

type ThreadLine = { id: string; text: string; createdAt: string; mine: boolean };

export function InboxScreen({
  initialCreatorId = null,
  onCloseChat,
  onOpen,
}: {
  initialCreatorId?: number | null;
  onCloseChat?: () => void;
  onOpen?: (flow: AppFlow) => void;
} = {}) {
  const { state } = useAppStore();
  const creatorPool = state.creatorsCache.length ? state.creatorsCache : creators;
  const [activeCreator, setActiveCreator] = useState<Creator | null>(
    creatorPool.find((creator) => creator.id === initialCreatorId) ?? null,
  );
  const [message, setMessage] = useState("");
  const [threadLines, setThreadLines] = useState<ThreadLine[]>([]);
  const [contextOpen, setContextOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [conversationFilter, setConversationFilter] = useState<"All" | "Unread" | "Campaigns">(
    "All",
  );
  const [apiMessages, setApiMessages] = useState<InboxMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (initialCreatorId) {
      setActiveCreator(
        creatorPool.find((creator) => creator.id === initialCreatorId) ?? creatorPool[0],
      );
    }
  }, [initialCreatorId, creatorPool]);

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

  useEffect(() => {
    if (!activeCreator) {
      setThreadLines([]);
      return;
    }
    let alive = true;
    api
      .listChatThread(activeCreator.id)
      .then((data) => {
        if (!alive) return;
        setThreadLines(data.lines || []);
      })
      .catch(() => {
        if (alive) setThreadLines([]);
      });
    return () => {
      alive = false;
    };
  }, [activeCreator?.id]);

  const fallbackMessages: InboxMessage[] = useMemo(
    () =>
      creatorPool.slice(0, 3).map((c, i) => ({
        id: `local-${c.id}`,
        creatorId: c.id,
        creatorName: c.name,
        creatorImage: c.image,
        preview:
          i === 0
            ? "I’ve uploaded the revised cut for review."
            : i === 1
              ? "Thanks! The 28th works perfectly."
              : "Your payment has been processed.",
        campaign: i === 0 ? "Summer Edit 2025" : "Monsoon Stories",
        time: i === 0 ? "2m" : i === 1 ? "1h" : "Yesterday",
        unread: i === 0 ? 2 : 0,
        category: "campaigns" as const,
      })),
    [creatorPool],
  );

  const source = apiMessages.length ? apiMessages : fallbackMessages;
  const visibleUnread = unreadCount || source.filter((m) => m.unread > 0).length;

  const filtered = source.filter((msg) => {
    if (conversationFilter === "Unread") return msg.unread > 0;
    if (conversationFilter === "Campaigns") return msg.category === "campaigns";
    return true;
  }).filter((msg) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return `${msg.creatorName} ${msg.preview} ${msg.campaign}`.toLowerCase().includes(q);
  });

  const closeChat = () => {
    setActiveCreator(null);
    onCloseChat?.();
  };

  const pushLocalOutgoing = (line: ThreadLine, creator: Creator, text: string) => {
    setThreadLines((items) =>
      items.some((item) => item.id === line.id) ? items : [...items, line],
    );
    setApiMessages((prev) => {
      const rest = prev.filter((m) => m.creatorId !== creator.id);
      return [
        {
          id: line.id,
          creatorId: creator.id,
          creatorName: creator.name,
          creatorImage: creator.image,
          preview: text,
          campaign: "Direct message",
          time: "now",
          unread: 0,
          category: "general" as const,
        },
        ...rest,
      ];
    });
  };

  const sendMessage = () => {
    const cleanMessage = message.trim();
    if (!cleanMessage || !activeCreator) return;
    setMessage("");
    void api
      .sendChatMessage(activeCreator.id, cleanMessage)
      .then((data) => pushLocalOutgoing(data.line, activeCreator, cleanMessage))
      .catch(() => setMessage(cleanMessage));
  };

  const openThread = (msg: InboxMessage) => {
    const resolvedId = msg.creatorId ?? 0;
    if (!resolvedId) return;
    const creator =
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
      } satisfies Creator);
    setActiveCreator(creator);
    setContextOpen(true);
    if (msg.unread > 0) {
      void api.markMessageRead(msg.id).then(() => {
        setApiMessages((prev) =>
          prev.map((item) => (item.id === msg.id ? { ...item, unread: 0 } : item)),
        );
        setUnreadCount((count) => Math.max(0, count - msg.unread));
      });
    }
  };

  return (
    <div className="screen inbox-screen">
      <StatusBar />
      <header className="inbox-head">
        <div>
          <small>CONVERSATIONS</small>
          <h1>Inbox</h1>
        </div>
        <button
          className="round-button"
          onClick={() => setSearchOpen((open) => !open)}
          aria-label="Search conversations"
        >
          <Icon name="search" size={18} />
        </button>
      </header>

      {searchOpen && (
        <div className="inbox-search">
          <Icon name="search" size={17} />
          <input
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search people, campaigns, messages"
          />
          {searchQuery ? (
            <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear search">
              <Icon name="close" size={14} />
            </button>
          ) : null}
        </div>
      )}

      <div className="inbox-filter-row" role="tablist" aria-label="Conversation filters">
        {(
          [
            ["All", "All"],
            ["Unread", `Unread${visibleUnread ? ` · ${visibleUnread}` : ""}`],
            ["Campaigns", "Campaigns"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={conversationFilter === key}
            className={conversationFilter === key ? "active" : ""}
            onClick={() => setConversationFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="inbox-list">
        {filtered.length === 0 ? (
          <div className="inbox-empty">
            <span>
              <Icon name="message" size={22} />
            </span>
            <strong>No conversations yet</strong>
            <p>
              {searchQuery
                ? "Nothing matches that search. Try another name or campaign."
                : conversationFilter === "Unread"
                  ? "You’re all caught up — no unread messages."
                  : "When brands and creators message, threads will show up here."}
            </p>
          </div>
        ) : (
          filtered.map((msg) => {
            const unread = msg.unread > 0;
            return (
              <button
                className={`inbox-thread ${unread ? "is-unread" : ""}`}
                key={msg.id}
                type="button"
                onClick={() => openThread(msg)}
              >
                <div className="inbox-avatar">
                  <img src={msg.creatorImage || ""} alt="" />
                  {unread ? <i /> : null}
                </div>
                <div className="inbox-copy">
                  <div className="inbox-copy-top">
                    <strong>{msg.creatorName || "Creator"}</strong>
                    <span>{msg.time}</span>
                  </div>
                  <p>{msg.preview}</p>
                  <small>{msg.campaign}</small>
                </div>
                {unread ? <b className="inbox-badge">{msg.unread}</b> : null}
              </button>
            );
          })
        )}
      </div>

      {activeCreator && (
        <section className="brand-chat-screen">
          <StatusBar />
          <header className="brand-chat-head">
            <button type="button" onClick={closeChat} aria-label="Back to inbox">
              ‹
            </button>
            <div className="brand-chat-person">
              <img src={activeCreator.image} alt={activeCreator.name} />
              <i />
            </div>
            <div>
              <strong>
                {activeCreator.name}
                <span>
                  <Icon name="check" size={8} />
                </span>
              </strong>
              <small>Active now · Collaboration accepted</small>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpen?.({ name: "profile-section", role: "brand", title: "Search conversation" })
              }
              aria-label="Search conversation"
            >
              <Icon name="search" size={16} />
            </button>
            <button
              type="button"
              onClick={() =>
                onOpen?.({ name: "profile-section", role: "brand", title: "Safety & reporting" })
              }
              aria-label="Safety and reporting"
            >
              <Icon name="shield" size={16} />
            </button>
          </header>

          <div className="brand-chat-body">
            {contextOpen && (
              <aside className="chat-campaign-context">
                <span className="chat-context-mark">TL</span>
                <div>
                  <small>ACTIVE COLLABORATION</small>
                  <strong>Summer Edit 2025</strong>
                  <p>1 Reel + 2 Stories · {activeCreator.price}</p>
                </div>
                <button type="button" onClick={() => setContextOpen(false)} aria-label="Dismiss">
                  <Icon name="close" size={13} />
                </button>
              </aside>
            )}

            <div className="chat-date-divider">
              <span>Today</span>
            </div>
            <div className="chat-safety-note">
              <Icon name="shield" size={13} />
              <p>
                This chat opened after the collaboration was accepted. Keep payments and project
                details on-platform.
              </p>
            </div>

            <div className="chat-message incoming">
              <img src={activeCreator.image} alt="" />
              <div>
                <p>Hi! Thanks for reaching out. I’d love to work on the Summer Edit campaign.</p>
                <small>10:24 AM</small>
              </div>
            </div>
            <div className="chat-message outgoing">
              <div>
                <p>
                  Great to have you, {activeCreator.name.split(" ")[0]}. I’m sharing the creative
                  direction and first review date here.
                </p>
                <small>
                  10:26 AM <Icon name="check" size={9} />
                </small>
              </div>
            </div>

            <div className="chat-brief-card">
              <div className="chat-brief-preview">
                <span>THE LOOM</span>
                <strong>
                  SUMMER
                  <br />
                  EDIT
                </strong>
              </div>
              <div>
                <small>CAMPAIGN BRIEF · PDF</small>
                <strong>Summer Edit — Creator Brief</strong>
                <p>4.8 MB · Shared by you</p>
              </div>
              <button
                type="button"
                onClick={() => onOpen?.({ name: "brief-preview", role: "brand" })}
                aria-label="Open campaign brief"
              >
                <Icon name="arrow" size={14} />
              </button>
            </div>

            <div className="chat-message incoming">
              <img src={activeCreator.image} alt="" />
              <div>
                <p>
                  I’ve reviewed the brief. The natural-light direction fits my content perfectly.
                </p>
                <small>10:31 AM</small>
              </div>
            </div>

            <div className="chat-quick-actions">
              <button
                type="button"
                onClick={() => setMessage("Can you share your first concept by Friday?")}
              >
                Set a deadline
              </button>
              <button
                type="button"
                onClick={() => setMessage("Would you like us to ship the products?")}
              >
                Discuss products
              </button>
            </div>

            {threadLines.map((line) =>
              line.mine ? (
                <div className="chat-message outgoing" key={line.id}>
                  <div>
                    <p>{line.text}</p>
                    <small>
                      {new Date(line.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      <Icon name="check" size={9} />
                    </small>
                  </div>
                </div>
              ) : (
                <div className="chat-message incoming" key={line.id}>
                  <img src={activeCreator.image} alt="" />
                  <div>
                    <p>{line.text}</p>
                    <small>
                      {new Date(line.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </small>
                  </div>
                </div>
              ),
            )}
          </div>

          <footer className="brand-chat-composer">
            <button
              type="button"
              aria-label="Add attachment"
              onClick={() =>
                onOpen?.({ name: "profile-section", role: "brand", title: "Add attachment" })
              }
            >
              <Icon name="plus" size={18} />
            </button>
            <div>
              <input
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") sendMessage();
                }}
                placeholder={`Message ${activeCreator.name.split(" ")[0]}…`}
              />
              <button
                type="button"
                aria-label="Add media"
                onClick={() =>
                  onOpen?.({ name: "profile-section", role: "brand", title: "Add media" })
                }
              >
                <Icon name="camera" size={16} />
              </button>
            </div>
            <button
              type="button"
              className={message.trim() ? "ready" : ""}
              aria-label="Send message"
              onClick={sendMessage}
            >
              <Icon name="arrow" size={16} />
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}
