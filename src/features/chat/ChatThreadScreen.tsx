import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../lib/api";
import { connectChatSocket } from "../../lib/chatSocket";
import { formatIstTime } from "../../lib/istDate";
import { startCall } from "../../lib/calls";
import type { BrandCard } from "../../lib/api";
import type { Creator } from "../../types";
import { CreatorDetail } from "../../components/sheets/CreatorDetail";
import { BrandProfileSheet } from "./BrandProfileSheet";
import "./chatProfile.css";
import "../calls/calls.css";
import { Icon } from "../../lib/icons";
import { StatusBar } from "../../components/ui/StatusBar";
import { useAppStore } from "../../store/AppStore";
import type { Booking, ChatLine } from "../../types";
import { DealBar, DealMessage } from "./DealBar";
import "./chatSnap.css";

function dayLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(date, today)) return "Today";
  if (sameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function ChatThreadScreen({
  threadId: initialThreadId,
  peerCreatorId,
  campaignHint,
  onBack,
}: {
  threadId?: string | null;
  peerCreatorId?: number | null;
  campaignHint?: string;
  onBack: () => void;
}) {
  const [threadId, setThreadId] = useState(initialThreadId || "");
  const [peerName, setPeerName] = useState("Chat");
  const [peerImage, setPeerImage] = useState("");
  const [peerCreatorIdLive, setPeerCreatorIdLive] = useState<number | undefined>(peerCreatorId ?? undefined);
  const [brandCard, setBrandCard] = useState<BrandCard | undefined>();
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileCreator, setProfileCreator] = useState<Creator | null>(null);
  const [campaign, setCampaign] = useState(campaignHint || "");
  const [messages, setMessages] = useState<ChatLine[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);
  const [live, setLive] = useState(false);
  const { state: app, toggleLike, toggleSaveCreator } = useAppStore();
  const role = app.role === "creator" ? "creator" : "brand";
  const [bookingId, setBookingId] = useState("");
  const [booking, setBooking] = useState<Booking | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<ReturnType<typeof connectChatSocket> | null>(null);
  const typingHideRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    const boot = initialThreadId
      ? api.openThread({ threadId: initialThreadId })
      : peerCreatorId
        ? api.openThread({ peerCreatorId, campaign: campaignHint })
        : Promise.reject(new Error("Missing chat target"));

    boot
      .then((data) => {
        if (!alive) return;
        setThreadId(data.threadId);
        setPeerName(data.peer.name || "Chat");
        setPeerImage(data.peer.image || "");
        if (data.peer.creatorId != null) setPeerCreatorIdLive(data.peer.creatorId);
        setBrandCard(data.peer.profile);
        setCampaign(data.campaign || campaignHint || "");
        setMessages(data.messages || []);
        if (data.bookingId) setBookingId(data.bookingId);
      })
      .catch(() => {
        if (alive) setError("Could not open this chat.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [initialThreadId, peerCreatorId, campaignHint]);

  useEffect(() => {
    if (!threadId) return;
    socketRef.current?.close();
    socketRef.current = connectChatSocket(threadId, {
      onStatus: (status) => setLive(status === "open"),
      onMessage: ({ message }) => {
        setMessages((prev) => {
          if (prev.some((item) => item.id === message.id)) return prev;
          return [
            ...prev,
            {
              id: message.id,
              senderUserId: message.senderUserId,
              text: message.text,
              createdAt: message.createdAt,
              mine: Boolean(message.mine),
              kind: message.kind,
              meta: message.meta,
            },
          ];
        });
      },
      onTyping: () => {
        setTyping(true);
        if (typingHideRef.current) window.clearTimeout(typingHideRef.current);
        typingHideRef.current = window.setTimeout(() => setTyping(false), 1800);
      },
    });

    // Fallback sync if websocket drops; keeps brand ↔ creator in lockstep.
    const poll = window.setInterval(() => {
      api
        .getThread(threadId)
        .then((data) => {
          setMessages((prev) => {
            if ((data.messages || []).length <= prev.length) return prev;
            return data.messages || prev;
          });
        })
        .catch(() => {});
    }, 5000);

    return () => {
      socketRef.current?.close();
      socketRef.current = null;
      window.clearInterval(poll);
      if (typingHideRef.current) window.clearTimeout(typingHideRef.current);
    };
  }, [threadId]);

  // The newest price card points at the booking this chat is about (a pair can have several bookings).
  const latestDealBooking = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const id = messages[i].meta?.bookingId;
      if (id) return id;
    }
    return "";
  }, [messages]);
  const dealMessages = useMemo(() => messages.filter((m) => m.kind && m.kind !== "text").length, [messages]);
  const activeBookingId = latestDealBooking || bookingId;

  useEffect(() => {
    if (!activeBookingId) return;
    let alive = true;
    const load = () =>
      api
        .getBooking(activeBookingId)
        .then(({ booking: b }) => alive && setBooking(b))
        .catch(() => {});
    void load();
    const id = window.setInterval(load, 6000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
    // A new price card or deal note means the booking changed: reload right away.
  }, [activeBookingId, dealMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, typing]);

  const timeline = useMemo(() => {
    const rows: Array<
      | { kind: "day"; id: string; label: string }
      | { kind: "msg"; id: string; message: ChatLine; first: boolean }
    > = [];
    let lastDay = "";
    let lastSender: string | null = null;
    for (const message of messages) {
      const label = dayLabel(message.createdAt);
      if (label !== lastDay) {
        rows.push({ kind: "day", id: `day-${label}-${message.id}`, label });
        lastDay = label;
        lastSender = null;
      }
      const plain = message.kind !== "offer" && message.kind !== "deal";
      const sender = plain ? (message.mine ? "me" : "them") : null;
      // A name label opens each run of messages from the same person (deal cards break a run).
      rows.push({ kind: "msg", id: message.id, message, first: sender !== null && sender !== lastSender });
      lastSender = sender;
    }
    return rows;
  }, [messages]);

  // Chat reads like a camera-first messenger on both sides: no bubbles, a coloured name label
  // per run and a thin bar beside each line.
  const snap = true;
  const peerFirst = (peerName || "").split(" ")[0] || "Them";
  const lastMineId = [...messages].reverse().find((m) => m.mine && m.kind !== "offer" && m.kind !== "deal")?.id;

  /** Brand: the creator's full profile. Creator: the brand's card. */
  const openProfile = async () => {
    if (role === "creator") {
      if (brandCard) setProfileOpen(true);
      return;
    }
    const id = peerCreatorIdLive;
    if (id == null) return;
    let found = app.creatorsCache.find((c) => c.id === id) || null;
    if (!found) {
      try {
        found = (await api.creator(id)).creator;
      } catch {
        found = null;
      }
    }
    if (found) {
      setProfileCreator(found);
      setProfileOpen(true);
    }
  };

  const send = async (override?: string) => {
    const value = (override ?? text).trim();
    if (!value || busy || !threadId) return;
    setBusy(true);
    setError("");
    const optimistic: ChatLine = {
      id: `local-${Date.now()}`,
      senderUserId: "me",
      text: value,
      createdAt: new Date().toISOString(),
      mine: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setText("");
    try {
      const { message } = await api.sendThreadMessage(threadId, value);
      setMessages((prev) => {
        const withoutLocal = prev.filter((item) => item.id !== optimistic.id);
        if (withoutLocal.some((item) => item.id === message.id)) return withoutLocal;
        return [...withoutLocal, message];
      });
    } catch {
      setMessages((prev) => prev.filter((item) => item.id !== optimistic.id));
      if (!override) setText(value);
      setError("Message failed to send. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`screen orbit-chat-screen${snap ? " is-snap" : ""}`}>
      <StatusBar />
      <header className="orbit-chat-head">
        <button type="button" className="orbit-chat-icon-btn" onClick={onBack} aria-label="Back">
          <Icon name="back" size={18} />
        </button>
        <div
          className="orbit-chat-peer is-tappable"
          role="button"
          tabIndex={0}
          aria-label={`View ${peerName}'s profile`}
          onClick={() => void openProfile()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && void openProfile()}
        >
          {peerImage ? (
            <img src={peerImage} alt="" />
          ) : (
            <span>{(peerName || "?").slice(0, 1).toUpperCase()}</span>
          )}
          <i className={live ? "is-live" : ""} />
        </div>
        <div className="orbit-chat-title is-tappable" onClick={() => void openProfile()}>
          <strong>{peerName}</strong>
          <small>
            {typing ? "Typing…" : live ? "Active now" : campaign || "Conversation"}
          </small>
        </div>
        <button
          type="button"
          className="orbit-chat-call"
          aria-label={`Call ${peerName}`}
          disabled={!threadId || loading}
          onClick={() => startCall(threadId, { name: peerName, image: peerImage || undefined })}
        >
          <Icon name="phone" size={18} />
        </button>
      </header>

      {booking ? (
        <DealBar booking={booking} role={role} onBooking={setBooking} />
      ) : campaign ? (
        <div className="orbit-chat-context">
          <span>COLLAB</span>
          <strong>{campaign}</strong>
        </div>
      ) : null}

      <div className="orbit-chat-thread">
        {loading && <p className="orbit-chat-status">Opening conversation…</p>}
        {!loading && !messages.length && !error && (
          <div className="orbit-chat-empty">
            <h3>Start the conversation</h3>
            <p>Align on brief, drafts, timelines, and delivery here.</p>
          </div>
        )}
        {timeline.map((row) =>
          row.kind === "day" ? (
            <div className="orbit-chat-day" key={row.id}>
              <span>{row.label}</span>
            </div>
          ) : row.message.kind === "offer" || row.message.kind === "deal" ? (
            <DealMessage key={row.id} message={row.message} booking={booking} role={role} onBooking={setBooking} />
          ) : snap ? (
            <div
              key={row.id}
              className={`orbit-chat-snap ${row.message.mine ? "mine" : "theirs"}${row.first ? " first" : ""}`}
            >
              {row.first ? <b className="orbit-chat-who">{row.message.mine ? "Me" : peerFirst}</b> : null}
              <p title={formatIstTime(new Date(row.message.createdAt))}>{row.message.text}</p>
              {row.message.id === lastMineId ? (
                <small className="orbit-chat-receipt">
                  {row.message.id.startsWith("local-") ? "Sending…" : "Delivered"} · {formatIstTime(new Date(row.message.createdAt))}
                </small>
              ) : null}
            </div>
          ) : (
            <div
              key={row.id}
              className={`orbit-chat-bubble ${row.message.mine ? "mine" : "theirs"}`}
            >
              {!row.message.mine && peerImage ? <img src={peerImage} alt="" /> : null}
              <div>
                <p>{row.message.text}</p>
                <small>
                  {formatIstTime(new Date(row.message.createdAt))}
                  {row.message.mine ? " · Sent" : ""}
                </small>
              </div>
            </div>
          ),
        )}
        {typing && snap && (
          <div className="orbit-chat-snap theirs first is-typing" aria-label={`${peerFirst} is typing`}>
            <b className="orbit-chat-who">{peerFirst}</b>
            <span className="orbit-chat-dots">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
        {typing && !snap && (
          <div className="orbit-chat-typing">
            <i />
            <i />
            <i />
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error ? <p className="orbit-chat-error">{error}</p> : null}

      {!text && threadId && !loading && (
        <div className="orbit-chat-quick" aria-label="Quick replies">
          {quickReplies(role, messages.length === 0).map((q) => (
            <button type="button" key={q} onClick={() => void send(q)} disabled={busy}>
              {q}
            </button>
          ))}
        </div>
      )}

      {profileOpen && brandCard && (
        <BrandProfileSheet
          card={brandCard}
          name={peerName}
          image={peerImage || undefined}
          onClose={() => setProfileOpen(false)}
          onCall={() => {
            setProfileOpen(false);
            startCall(threadId, { name: peerName, image: peerImage || undefined });
          }}
        />
      )}
      {profileOpen && profileCreator && (
        <CreatorDetail
          creator={profileCreator}
          liked={app.likedIds.includes(profileCreator.id)}
          saved={app.savedIds.includes(profileCreator.id)}
          onLike={() => void toggleLike(profileCreator.id)}
          onSave={() => void toggleSaveCreator(profileCreator.id)}
          onClose={() => setProfileOpen(false)}
          onBook={() => {
            setProfileOpen(false);
            window.dispatchEvent(new CustomEvent("orbitly:book-creator", { detail: profileCreator }));
          }}
        />
      )}

      <form
        className="orbit-chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <input
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            socketRef.current?.sendTyping();
          }}
          placeholder={snap ? "Send a chat" : `Message ${peerName.split(" ")[0] || "them"}…`}
          enterKeyHint="send"
        />
        <button type="submit" disabled={busy || !text.trim() || !threadId} aria-label="Send">
          <Icon name="arrow" size={16} />
        </button>
      </form>
    </div>
  );
}

/** One-tap replies for the moments that come up in every booking. */
function quickReplies(role: "brand" | "creator", fresh: boolean) {
  if (role === "brand")
    return fresh
      ? ["Hi! Excited to work with you", "Sharing the brief now", "What time works for you?"]
      : ["Sounds good", "Can you share a draft?", "On my way to the spot", "Thank you!"];
  return fresh
    ? ["Hi! Happy to collaborate", "Can you share the brief?", "What's the exact spot?"]
    : ["On my way", "Reached the spot", "Draft shared", "Thank you!"];
}
