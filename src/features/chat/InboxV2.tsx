import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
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

function scrollParent(node: HTMLElement | null): HTMLElement | null {
  for (let el = node?.parentElement ?? null; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === "auto" || overflowY === "scroll") return el;
  }
  return null;
}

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

export type NewChatPerson = { key: string; name: string; image?: string; subtitle?: string };

/** Shared light inbox ("Let's Stay Connected") used by both the creator and brand apps. */
export function InboxV2({
  className = "",
  onBack,
  canOpen,
  onOpen,
  imageFor,
  emptyText,
  newChat,
  heroArt,
  emptyArt,
}: {
  /** Optional decoration drawn inside the header (influencer side only). */
  heroArt?: ReactNode;
  /** Optional illustration above the empty-state copy. */
  emptyArt?: ReactNode;
  className?: string;
  /** Shows a back button when given. */
  onBack?: () => void;
  /** Whether a conversation can be opened (e.g. it has a chat thread). */
  canOpen: (msg: InboxMessage) => boolean;
  onOpen: (msg: InboxMessage) => void;
  /** Better photo for a conversation, when the app knows one. */
  imageFor?: (msg: InboxMessage) => string | undefined;
  emptyText: string;
  /** "+" in the favorites row: people the user can start (or jump into) a chat with. */
  newChat?: {
    title: string;
    hint: string;
    loadPeople: (messages: InboxMessage[]) => Promise<NewChatPerson[]> | NewChatPerson[];
    onPick: (person: NewChatPerson) => void;
  };
}) {
  const [tab, setTab] = useState<InboxTab>("all");
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [query, setQuery] = useState("");
  // Which filter button opened the menu: the one in the header, or the one on the pinned bar.
  const [menuAt, setMenuAt] = useState<"hero" | "favs" | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);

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
    if (!menuAt) return;
    const close = (event: PointerEvent) => {
      if (!(event.target as Element | null)?.closest?.(".inbox-v2-filter")) setMenuAt(null);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMenuAt(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuAt]);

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

  const rootRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const favsRef = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);

  // Header scrolls away and the favorites pin to the top (compact once pinned).
  useLayoutEffect(() => {
    const root = rootRef.current;
    const scroller = scrollParent(root);
    if (!root || !scroller) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let wasPinned = false;
    let lastTop = scroller.scrollTop;
    let direction = 0; // +1 scrolling down, -1 scrolling up
    let settleTimer = 0;
    let settling = false;
    const hasScrollEnd = "onscrollend" in window;

    // Where the inbox starts inside the scroller, and how far the header reaches.
    const heroTop = () =>
      root.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const heroHeight = () => heroRef.current?.offsetHeight ?? 0;

    const update = () => {
      frame = 0;
      const hero = heroRef.current;
      const heroH = heroHeight();
      // One gradient is sliced across the header and the favorites bar so they read as one block.
      // Exact (sub-pixel) heights, so the two slices meet without a visible seam.
      root.style.setProperty("--hero-h", `${hero?.getBoundingClientRect().height ?? heroH}px`);
      root.style.setProperty("--favs-h", `${favsRef.current?.getBoundingClientRect().height ?? 0}px`);
      // Always leave enough room to scroll the whole header away, even with a short list.
      if (favsRef.current) {
        const needed = `${scroller.clientHeight + heroH}px`;
        if (root.style.minHeight !== needed) root.style.minHeight = needed;
      }
      const top = scroller.getBoundingClientRect().top;
      const isPinned = Boolean(hero && hero.getBoundingClientRect().bottom <= top + 1);
      if (isPinned !== wasPinned) {
        wasPinned = isPinned;
        setPinned(isPinned);
      }
    };

    // Never rest with the header half-visible: finish the scroll to the favorites
    // (scrolling down) or back to the full header (scrolling up).
    const settle = () => {
      if (!favsRef.current || settling) return;
      const start = heroTop();
      const offset = scroller.scrollTop - start;
      const heroH = heroHeight();
      if (offset <= 1 || offset >= heroH - 1) return;
      const collapse = direction > 0 ? offset > heroH * 0.15 : offset > heroH * 0.85;
      settling = true;
      scroller.scrollTo({ top: start + (collapse ? heroH : 0), behavior: reduceMotion ? "auto" : "smooth" });
      window.setTimeout(() => (settling = false), 450);
    };

    const onScroll = () => {
      const now = scroller.scrollTop;
      if (now !== lastTop) direction = now > lastTop ? 1 : -1;
      lastTop = now;
      if (!frame) frame = requestAnimationFrame(update);
      // Browsers without "scrollend": settle once scrolling has been quiet for a moment.
      if (!hasScrollEnd) {
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(settle, 160);
      }
    };
    const onScrollEnd = () => {
      window.clearTimeout(settleTimer);
      settle();
    };

    update();
    // Re-measure when the header or favourites change size (web fonts loading, text wrapping).
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onScroll) : null;
    if (heroRef.current) resize?.observe(heroRef.current);
    if (favsRef.current) resize?.observe(favsRef.current);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("scrollend", onScrollEnd);
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      resize?.disconnect();
      window.clearTimeout(settleTimer);
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("scrollend", onScrollEnd);
      window.removeEventListener("resize", onScroll);
      root.style.minHeight = "";
    };
  }, [contacts.length, Boolean(newChat)]);

  const filterControl = (at: "hero" | "favs") => (
    <div className={`inbox-v2-filter at-${at}`}>
      <button
        className={`inbox-v2-icon chevron-down ${menuAt === at ? "open" : ""}`}
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuAt === at}
        aria-label={`Filter: ${TAB_LABELS[tab]}`}
        onClick={() => setMenuAt((v) => (v === at ? null : at))}
      >
        <Icon name="chevron" size={17} />
        {tab !== "all" && <i aria-hidden="true" />}
      </button>
      {menuAt === at && (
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
                setMenuAt(null);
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
  );

  return (
    <div
      ref={rootRef}
      className={`screen inbox-v2 ${contacts.length || newChat ? "has-favs" : ""} ${className}`}
    >
      <header className="inbox-v2-hero" ref={heroRef}>
        <StatusBar />
        {heroArt}
        <div className="inbox-v2-toolbar">
          {onBack && (
            <button className="inbox-v2-icon" type="button" onClick={onBack} aria-label="Back">
              <Icon name="back" size={17} />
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
          {filterControl("hero")}
        </div>

        <h1>
          Let’s Stay
          <br />
          Connected
        </h1>

      </header>

      {(contacts.length > 0 || newChat) && (
        <section
          ref={favsRef}
          className={`inbox-v2-favs ${pinned ? "is-pinned" : ""}`}
          aria-label="Favorites"
        >
          <div className="inbox-v2-people" role="list">
            {newChat && (
              <button
                type="button"
                role="listitem"
                className="inbox-v2-add"
                onClick={() => setNewChatOpen(true)}
                aria-label={newChat.title}
              >
                <span className="inbox-v2-avatar lg add">
                  <Icon name="plus" size={20} />
                </span>
                <small>New</small>
              </button>
            )}
            {contacts.map((msg) => (
              <button key={msg.id} type="button" role="listitem" onClick={() => openContact(msg)}>
                <Avatar msg={msg} size="lg" image={imageFor?.(msg)} />
                <small>{contactName(msg).split(" ")[0]}</small>
              </button>
            ))}
          </div>
          {pinned && filterControl("favs")}
        </section>
      )}

      {newChat && newChatOpen && (
        <NewChatSheet
          title={newChat.title}
          hint={newChat.hint}
          load={() => newChat.loadPeople(messages)}
          onClose={() => setNewChatOpen(false)}
          onPick={(person) => {
            setNewChatOpen(false);
            newChat.onPick(person);
          }}
        />
      )}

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
            {emptyArt}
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

function NewChatSheet({
  title,
  hint,
  load,
  onClose,
  onPick,
}: {
  title: string;
  hint: string;
  load: () => Promise<NewChatPerson[]> | NewChatPerson[];
  onClose: () => void;
  onPick: (person: NewChatPerson) => void;
}) {
  const [people, setPeople] = useState<NewChatPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    Promise.resolve(load())
      .then((list) => alive && setPeople(list))
      .catch(() => alive && setFailed(true));
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const q = query.trim().toLowerCase();
  const shown = (people ?? []).filter(
    (p) => !q || `${p.name} ${p.subtitle ?? ""}`.toLowerCase().includes(q),
  );

  return createPortal(
    <div className="inbox-v2-sheet-layer" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="inbox-v2-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <i className="inbox-v2-sheet-grab" aria-hidden="true" />
        <header>
          <div>
            <strong>{title}</strong>
            <small>{hint}</small>
          </div>
          <button type="button" className="inbox-v2-icon" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>
        <label className="inbox-v2-search wide">
          <Icon name="search" size={15} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name"
            aria-label="Search people"
          />
        </label>
        <div className="inbox-v2-sheet-list">
          {failed && <p className="inbox-v2-sheet-note">Couldn’t load people. Check your connection and try again.</p>}
          {!failed && people === null && <p className="inbox-v2-sheet-note">Loading…</p>}
          {!failed && people !== null && !shown.length && (
            <p className="inbox-v2-sheet-note">{q ? "No one matches that name." : "No one to message yet."}</p>
          )}
          {shown.map((person) => (
            <button key={person.key} type="button" onClick={() => onPick(person)}>
              <span className="inbox-v2-avatar md">
                {person.image ? <img src={person.image} alt="" /> : <b>{person.name.slice(0, 1).toUpperCase()}</b>}
              </span>
              <span>
                <strong>{person.name}</strong>
                {person.subtitle && <small>{person.subtitle}</small>}
              </span>
              <Icon name="chevron" size={15} />
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
