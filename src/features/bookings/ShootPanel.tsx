import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { Booking, ContentPlan } from "../../types";
import "./bookings.css";

type Role = "brand" | "creator";

export const isRemoteBooking = (b: Pick<Booking, "location">) => /^remote\b/i.test(b.location || "");

const mapsUrl = (b: Booking) =>
  b.geo
    ? `https://www.google.com/maps/dir/?api=1&destination=${b.geo.lat},${b.geo.lon}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.location)}`;

/**
 * Where the shoot happens. The creator only sees the area until they accept; after that the brand's
 * exact spot and directions unlock.
 */
export function ShootSpot({ booking, role }: { booking: Booking; role: Role }) {
  if (isRemoteBooking(booking))
    return (
      <div className="ob-spot-card">
        <span className="ob-spot-icon">
          <Icon name="briefcase" size={16} />
        </span>
        <p>
          <small>FORMAT</small>
          <strong>Remote shoot</strong>
          <em>The brand ships the product — no visit needed.</em>
        </p>
      </div>
    );
  if (booking.locationHidden)
    return (
      <div className="ob-spot-card locked">
        <span className="ob-spot-icon">
          <Icon name="shield" size={16} />
        </span>
        <p>
          <small>AREA</small>
          <strong>{booking.location}</strong>
          <em>The brand's exact location unlocks when you accept.</em>
        </p>
      </div>
    );
  return (
    <div className="ob-spot-card">
      <span className="ob-spot-icon">
        <Icon name="pin" size={16} />
      </span>
      <p>
        <small>{role === "creator" ? "BRAND LOCATION" : "SHOOT SPOT"}</small>
        <strong>{booking.location}</strong>
        {booking.geo && (
          <em>
            {booking.geo.lat.toFixed(5)}, {booking.geo.lon.toFixed(5)}
          </em>
        )}
      </p>
      {role === "creator" && (
        <a className="ob-spot-go" href={mapsUrl(booking)} target="_blank" rel="noreferrer">
          Directions
        </a>
      )}
    </div>
  );
}

/**
 * Two-way shoot codes. Each side reads its own code out loud and types the other side's code.
 * Both start codes → shoot starts. "Shoot done" + the brand's confirm → 40% held, the creator's token share paid; content follows.
 *
 * Pass `booking` when the parent already polls; otherwise the panel loads and polls `bookingId` itself.
 */
export function ShootPanel({
  bookingId,
  booking: controlled,
  role,
  onBooking,
}: {
  bookingId: string;
  booking?: Booking;
  role: Role;
  onBooking?: (b: Booking) => void;
}) {
  const [own, setOwn] = useState<Booking | null>(null);
  const b = controlled ?? own;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"" | "enter" | "refresh" | "done">("");
  const [error, setError] = useState("");
  // Start codes stay hidden until the creator reaches the spot; "Already together?" shows them anyway.
  const [showCodesAnyway, setShowCodesAnyway] = useState(false);
  // Start codes live in a sheet that slides up on arrival, not inline on the page.
  const [sheetOpen, setSheetOpen] = useState(false);
  const autoOpened = useRef("");
  const onBookingRef = useRef(onBooking);
  onBookingRef.current = onBooking;
  const update = (next: Booking) => {
    setOwn(next);
    onBookingRef.current?.(next);
  };

  const load = useCallback(async () => {
    try {
      const { booking } = await api.getBooking(bookingId);
      setOwn(booking);
      onBookingRef.current?.(booking);
    } catch {
      /* keep the last known state */
    }
  }, [bookingId]);

  useEffect(() => {
    if (controlled) return;
    void load();
    const t = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(t);
  }, [controlled, load]);

  const phase = b?.handshake?.phase;
  useEffect(() => {
    setCode("");
    setError("");
  }, [phase, b?.status]);

  const startReady =
    !!b &&
    b.status === "accepted" &&
    b.handshake?.phase !== "end" &&
    (Boolean(b.journey?.arrivedAt) || isRemoteBooking(b) || !b.geo || showCodesAnyway || Boolean(b.handshake?.iEntered || b.handshake?.theyEntered));
  useEffect(() => {
    if (!startReady) {
      setSheetOpen(false);
      return;
    }
    if (b && autoOpened.current !== b.id) {
      autoOpened.current = b.id;
      setSheetOpen(true);
    }
  }, [startReady, b?.id]);

  if (!b) return <p className="ob-small center">Loading shoot codes…</p>;

  const peer = role === "brand" ? (b.creatorName || "the creator").split(" ")[0] : b.brandName || "the brand";
  const m = b.money;

  if (b.status === "completed")
    return (
      <section className="hs2 done" aria-live="polite">
        <div className="hs2-done-head">
          <span className="hs2-done-badge">
            <Icon name="check" size={16} />
          </span>
          <div>
            <small>{b.shotAt ? "BOOKING COMPLETE" : "SHOOT COMPLETE"}</small>
            <strong>
              {b.balanceMode === "direct"
                ? role === "brand"
                  ? `${formatInr(m?.direct ?? 0)} paid directly`
                  : `${formatInr(m?.direct ?? 0)} received directly`
                : role === "brand"
                  ? b.shotAt
                    ? `${formatInr(m?.total ?? 0)} paid in 3 parts`
                    : `${formatInr(m?.balance ?? 0)} balance charged`
                  : `${formatInr(m?.payout ?? 0)} released to you`}
            </strong>
          </div>
        </div>
        <p className="hs2-sub">
          {b.balanceMode === "direct"
            ? role === "brand"
              ? `Token ${formatInr(m?.token ?? 0)} through Orbitly, balance paid to ${peer} yourself.`
              : (m?.commissionDue ?? 0) > 0
                ? `${formatInr(m?.commissionDue ?? 0)} commission is due to Orbitly — clear it in Earnings.`
                : `The rest of your payout was released from escrow.`
            : role === "brand"
            ? `Total ${formatInr(m?.paid ?? 0)} paid to Orbitly. ${peer} receives their fee minus commission.`
            : `Fee ${formatInr(b.creatorFee ?? 0)} minus ${Math.round((b.commissionRate ?? 0) * 100)}% commission. It shows in Earnings.`}
        </p>
      </section>
    );

  // Shooting, then "Shoot done" → the brand confirms. No end codes.
  if (b.status === "in_progress" && !b.shotAt) return <LiveStage booking={b} role={role} peer={peer} onBooking={update} />;

  // Shoot confirmed: the content is delivered and approved here — part 3 of the payment.
  if (b.shotAt && ["in_progress", "delivered"].includes(b.status))
    return <ContentStage booking={b} role={role} peer={peer} onBooking={update} />;

  const h = b.handshake;
  if (!h || !["accepted", "in_progress"].includes(b.status)) return null;

  const isEnd = h.phase === "end";

  // In person: the start codes appear once the creator has arrived at the brand's spot.
  const awaitingArrival =
    !isEnd &&
    b.status === "accepted" &&
    !isRemoteBooking(b) &&
    Boolean(b.geo) &&
    !b.journey?.arrivedAt &&
    !h.iEntered &&
    !h.theyEntered &&
    !showCodesAnyway;
  if (awaitingArrival) {
    const started = Boolean(b.journey?.startedAt);
    return (
      <section className="hs3-locked" aria-live="polite">
        <span className="hs3-lock-icon">
          <Icon name="shield" size={16} />
        </span>
        <div>
          <strong>Start codes unlock on arrival</strong>
          <small>
            {role === "creator"
              ? started
                ? `They appear here when you reach ${peer}.`
                : `Tap Start trip, then your codes appear when you reach ${peer}.`
              : `They appear here when ${peer} reaches your spot.`}
          </small>
        </div>
        <button
          type="button"
          className="hs3-lock-skip"
          onClick={() => {
            setShowCodesAnyway(true);
            setSheetOpen(true);
          }}
        >
          Already together? Show codes
        </button>
      </section>
    );
  }

  const submitCode = async (value: string) => {
    setBusy("enter");
    setError("");
    try {
      const { booking } = await api.enterShootCode(b.id, value);
      update(booking);
      setCode("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "That code didn't work");
      setCode("");
    } finally {
      setBusy("");
    }
  };

  const refresh = async () => {
    setBusy("refresh");
    setError("");
    try {
      const { booking } = await api.refreshShootCode(b.id);
      update(booking);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't make a new code");
    } finally {
      setBusy("");
    }
  };

  // One thing at a time. The creator asks for the brand's code first, then reads theirs back.
  const creatorEntered = role === "creator" ? h.iEntered : h.theyEntered;
  const brandEntered = role === "brand" ? h.iEntered : h.theyEntered;
  const myTurnToType = role === "creator" ? !creatorEntered : creatorEntered && !brandEntered;
  const stage = !creatorEntered ? "first" : "second";
  const doneCount = (creatorEntered ? 1 : 0) + (brandEntered ? 1 : 0);
  const label = isEnd ? "END CODES" : "START CODES";

  const digits = (
    <div className="hs3-digits" aria-label={`Your code ${h.myCode.split("").join(" ")}`}>
      {h.myCode.split("").map((d, i) => (
        <span key={`${h.myCode}-${i}`} style={{ animationDelay: `${i * 35}ms` }}>
          {d}
        </span>
      ))}
    </div>
  );

  const entry = (
    <>
      <label className={`hs3-boxes ${error ? "bad" : ""}`}>
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          aria-label={`${peer}'s ${isEnd ? "end" : "start"} code`}
          onChange={(e) => {
            const next = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(next);
            setError("");
            if (next.length === 6 && !busy) void submitCode(next);
          }}
        />
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={i === code.length ? "caret" : code[i] ? "filled" : ""}>
            {code[i] || ""}
          </span>
        ))}
      </label>
      <p className={`hs3-hint ${error ? "bad" : ""}`}>
        {error ||
          (busy === "enter"
            ? "Checking…"
            : h.attemptsLeft < 5
              ? `${h.attemptsLeft} ${h.attemptsLeft === 1 ? "try" : "tries"} left`
              : "The code is checked as soon as you type the 6th digit")}
      </p>
    </>
  );

  let body: ReactNode;
  if (myTurnToType) {
    body = (
      <div className="hs3-stage" key={`${stage}-type`}>
        <p className="hs3-ask">
          Ask {peer} for their {isEnd ? "end" : "start"} code
        </p>
        <p className="hs3-copy">
          {isEnd
            ? role === "brand"
              ? `Typing it in wraps the shoot and pays the ${formatInr(m?.shootPayment ?? 0)} shoot payment. It's held until you approve the content.`
              : `Typing it in wraps the shoot and releases ${formatInr(m?.tokenRelease ?? 0)} to you.`
            : `They'll find it on their phone. Type it here once you've met.`}
        </p>
        {entry}
      </div>
    );
  } else {
    const waitingOnThem = role === "creator" ? creatorEntered && !brandEntered : !creatorEntered;
    body = (
      <div className="hs3-stage" key={`${stage}-show`}>
        {role === "creator" && creatorEntered && (
          <p className="hs3-confirmed">
            <Icon name="check" size={12} /> {peer}'s code matched
          </p>
        )}
        <p className="hs3-ask">Read your code to {peer}</p>
        <p className="hs3-copy">
          {waitingOnThem && role === "brand"
            ? `${peer} types it on their phone${isEnd ? " to finish the shoot" : ""}.`
            : `${peer} types it on their phone${isEnd ? ". That wraps the shoot" : ". The shoot starts when it matches"}.`}
        </p>
        {digits}
        <button type="button" className="hs3-link" disabled={!!busy} onClick={() => void refresh()}>
          <Icon name="clock" size={12} /> {busy === "refresh" ? "Making a new code…" : "Get a new code"}
        </button>
        {isEnd && role === "brand" && <PayParts booking={b} />}
      </div>
    );
  }

  const panel = (
    <section className={`hs3 ${isEnd ? "end" : "start"}`} aria-live="polite">
      {(
        <header className="hs3-head">
          <small>{label}</small>
          <div className="hs3-progress" aria-label={`${doneCount} of 2 codes matched`}>
            <i className={doneCount > 0 ? "on" : stage === "first" ? "now" : ""} />
            <i className={doneCount > 1 ? "on" : stage === "second" ? "now" : ""} />
          </div>
        </header>
      )}
      {body}
      {error && !myTurnToType && <p className="booking-error">{error}</p>}
      {(
        <p className="hs3-foot">
          <Icon name="shield" size={11} />
          <span>Codes prove you met in person. Never share them in chat.</span>
        </p>
      )}
    </section>
  );

  if (isEnd || b.status !== "accepted") return panel;

  // Before the shoot: a small card here, the code boxes in a sheet that slides up from the bottom.
  const arrivedText = b.journey?.arrivedAt
    ? role === "brand"
      ? `${peer} has arrived`
      : "You've arrived"
    : "Ready to start";
  return (
    <>
      <button type="button" className="hs3-ready" onClick={() => setSheetOpen(true)}>
        <span className="hs3-ready-icon">
          <Icon name="check" size={15} />
        </span>
        <span className="hs3-ready-text">
          <strong>{arrivedText}</strong>
          <small>{doneCount ? `${doneCount} of 2 start codes matched` : "Swap start codes to begin the shoot"}</small>
        </span>
        <span className="hs3-ready-go">Open codes</span>
      </button>
      {sheetOpen &&
        createPortal(
          <div className="code-sheet-layer" role="dialog" aria-modal="true" aria-label="Start codes" onClick={() => setSheetOpen(false)}>
            <section className="code-sheet" onClick={(e) => e.stopPropagation()}>
              <span className="code-sheet-grabber" aria-hidden />
              <header className="code-sheet-head">
                <div>
                  <small>{arrivedText.toUpperCase()}</small>
                  <h3>Swap start codes</h3>
                </div>
                <button type="button" className="code-sheet-close" aria-label="Close" onClick={() => setSheetOpen(false)}>
                  <Icon name="close" size={15} />
                </button>
              </header>
              {panel}
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}

/** What the creator hands over for each content plan. */
const CONTENT_PLAN: Record<ContentPlan, { label: string; step: string; creatorAsk: string; creatorCopy: (brand: string) => string; brandWait: (creator: string) => string; brandDue: (creator: string) => string; field: string }> = {
  creator: {
    label: "ON THE CREATOR'S PAGE",
    step: "Post the reel",
    creatorAsk: "Post the reel and share the link",
    creatorCopy: (brand) => `Post it on your page with ${brand} as a collaborator, then paste the link here.`,
    brandWait: (creator) => `${creator} is posting the reel on their page with you as a collaborator`,
    brandDue: (creator) => `${creator} posts the reel`,
    field: "Link to the post",
  },
  brand: {
    label: "FOR THE BRAND'S PAGE",
    step: "Send the edited video",
    creatorAsk: "Send the edited video",
    creatorCopy: (brand) => `Edit the video for ${brand}'s page and share a download link (Drive, Dropbox or WeTransfer).`,
    brandWait: (creator) => `${creator} is editing the video for your page`,
    brandDue: (creator) => `${creator} sends the edited video`,
    field: "Link to the edited video",
  },
  raw: {
    label: "RAW FOOTAGE",
    step: "Send the raw footage",
    creatorAsk: "Send the raw footage",
    creatorCopy: (brand) => `Upload the raw clips and share a download link with ${brand} (Drive, Dropbox or WeTransfer).`,
    brandWait: (creator) => `${creator} is uploading the raw footage`,
    brandDue: (creator) => `${creator} sends the footage`,
    field: "Link to the footage",
  },
};

/** The three parts of the payment and where the booking is: token → shoot → content. */
function PayParts({ booking: b }: { booking: Booking }) {
  const m = b.money;
  if (!m) return null;
  const parts = [
    { label: "Token · on booking", amount: m.token, done: true },
    { label: "Shoot · when you confirm it", amount: m.shootPayment, done: Boolean(b.shotAt) },
    { label: "Content · when you approve", amount: m.finalPayment, done: b.status === "completed" },
  ];
  const now = parts.findIndex((p) => !p.done);
  return (
    <ol className="payparts" aria-label="Payment in three parts">
      {parts.map((p, i) => (
        <li key={p.label} className={p.done ? "done" : i === now ? "now" : ""}>
          <i>{p.done ? <Icon name="check" size={11} /> : i + 1}</i>
          <span>{p.label}</span>
          <b>{formatInr(p.amount)}</b>
        </li>
      ))}
    </ol>
  );
}

const DAY = 24 * 60 * 60 * 1000;
const IST_OFFSET = 5.5 * 60 * 60 * 1000;

/** The IST calendar day `days` from now, at `hour`:00 IST. */
function istAt(days: number, hour: number) {
  const ist = new Date(Date.now() + IST_OFFSET);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + days, hour) - IST_OFFSET;
}

/** "Tue, 6:00 pm" */
const dueLabel = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "numeric", minute: "2-digit" }) : "";
const clockLabel = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

/** "1d 4h", "3h 20m", "12 min" */
function spanLabel(ms: number) {
  const m = Math.max(1, Math.round(Math.abs(ms) / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60 ? `${m % 60}m` : ""}`.trim();
  return `${Math.floor(h / 24)}d ${h % 24 ? `${h % 24}h` : ""}`.trim();
}

/** When the creator can say the content will be ready. */
function dueChoices(raw: boolean) {
  const now = Date.now();
  const tonight = istAt(0, 21);
  const choices: { id: string; title: string; sub: string; at: number }[] = [];
  if (raw) choices.push({ id: "now", title: "Handed over", sub: "At the shoot", at: now });
  if (tonight - now > 60 * 60 * 1000) choices.push({ id: "today", title: "Today", sub: "by 9 pm", at: tonight });
  for (const days of [1, 2, 3]) {
    const at = istAt(days, 18);
    const day = new Date(at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" });
    choices.push({ id: `d${days}`, title: days === 1 ? "Tomorrow" : `In ${days} days`, sub: `${day} · 6 pm`, at });
  }
  return choices.slice(0, 4);
}

/** Ticks every `ms` so countdowns stay current. */
function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** The shoot is running → creator taps "Shoot done" and picks a due date → the brand confirms (or it confirms itself in 2h). */
function LiveStage({ booking: b, role, peer, onBooking }: { booking: Booking; role: Role; peer: string; onBooking: (b: Booking) => void }) {
  const wrappedAt = b.wrappedAt || b.handshake?.wrapAt;
  const now = useNow(wrappedAt ? 30_000 : 1000);
  const [picking, setPicking] = useState(false);
  const raw = b.contentPlan === "raw";
  const choices = dueChoices(raw);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const plan = CONTENT_PLAN[b.contentPlan || "creator"];
  const m = b.money;

  const act = async (label: string, fn: () => Promise<{ booking: Booking }>) => {
    setBusy(label);
    setError("");
    try {
      onBooking((await fn()).booking);
      setPicking(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy("");
    }
  };

  const until = wrappedAt ? Date.parse(wrappedAt) : now;
  const elapsed = b.startedAt ? Math.max(0, Math.floor((until - Date.parse(b.startedAt)) / 1000)) : 0;
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const timer = `${elapsed >= 3600 ? `${Math.floor(elapsed / 3600)}:` : ""}${pad2(Math.floor((elapsed % 3600) / 60))}:${pad2(elapsed % 60)}`;
  const startedClock = b.startedAt ? clockLabel(Date.parse(b.startedAt)) : "";
  const autoAt = wrappedAt ? clockLabel(Date.parse(wrappedAt) + 2 * 60 * 60 * 1000) : "";
  // Default: handed over (raw footage) or the day after the shoot.
  const picked = choices.find((c) => c.id === choice) ?? (raw ? choices[0] : choices.find((c) => c.id === "d1") ?? choices[0]);
  const handedOver = raw && b.contentDueAt && wrappedAt && Date.parse(b.contentDueAt) - Date.parse(wrappedAt) < 5 * 60_000;

  // Brand: confirm the shoot (raw footage can be approved on the spot).
  if (wrappedAt && role === "brand") {
    return (
      <section className="hs3 end content" aria-live="polite">
        <header className="hs3-head">
          <small>SHOOT DONE · CONFIRM</small>
          <span className="hs4-duration">{timer}</span>
        </header>
        <div className="hs3-stage" key="confirm">
          <p className="hs3-ask">{raw ? "Got the footage?" : "Confirm the shoot"}</p>
          <p className="hs3-copy">
            {raw
              ? handedOver
                ? `Approve to finish the booking and pay the rest.`
                : `Footage due ${dueLabel(b.contentDueAt)}. If you already have it, approve now to finish.`
              : `${plan.brandDue(peer)} by ${dueLabel(b.contentDueAt)}. Confirming pays ${formatInr(m?.shootPayment ?? 0)}, held until you approve the content.`}
          </p>
          {raw ? (
            <>
              <button type="button" className="hs3-primary" disabled={!!busy} onClick={() => void act("finish", () => api.bookingAction(b.id, "confirm-shoot", { finish: true }))}>
                <Icon name="check" size={15} />
                {busy === "finish" ? "Finishing…" : `Approve & pay ${formatInr(m?.balanceDue ?? 0)}`}
              </button>
              <button type="button" className="hs3-link" disabled={!!busy} onClick={() => void act("confirm", () => api.bookingAction(b.id, "confirm-shoot"))}>
                {busy === "confirm" ? "Confirming…" : `Footage comes later · confirm the shoot`}
              </button>
            </>
          ) : (
            <button type="button" className="hs3-primary" disabled={!!busy} onClick={() => void act("confirm", () => api.bookingAction(b.id, "confirm-shoot"))}>
              <Icon name="check" size={15} />
              {busy === "confirm" ? "Confirming…" : "Confirm shoot"}
            </button>
          )}
          <PayParts booking={b} />
        </div>
        {error && <p className="booking-error">{error}</p>}
        <p className="hs3-foot">
          <Icon name="clock" size={11} />
          <span>Confirms automatically at {autoAt}</span>
        </p>
      </section>
    );
  }

  let action: ReactNode;
  if (wrappedAt) {
    action = (
      <div className="hs4-wait">
        <span className="hs4-wait-dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <span>
          Waiting for {peer} to confirm · automatically at {autoAt}
        </span>
      </div>
    );
  } else if (role === "brand") {
    action = (
      <div className="hs4-wait">
        <span className="hs4-wait-dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <span>{peer} taps Shoot done when finished, then you confirm</span>
      </div>
    );
  } else if (picking) {
    action = (
      <div className="hs4-pick">
        <small>{raw ? "WHEN DOES THE BRAND GET THE FOOTAGE?" : "WHEN WILL THE CONTENT BE READY?"}</small>
        <div className="hs4-pick-grid" role="radiogroup" aria-label="Content ready by">
          {choices.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={picked.id === c.id} className={picked.id === c.id ? "on" : ""} onClick={() => setChoice(c.id)}>
              <b>{c.title}</b>
              <span>{c.sub}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="hs4-done"
          disabled={!!busy}
          onClick={() => void act("done", () => api.markShootDone(b.id, new Date(picked.at).toISOString()))}
        >
          <Icon name="check" size={16} />
          {busy === "done" ? "One moment…" : "Shoot done"}
        </button>
        <button type="button" className="hs4-back" onClick={() => setPicking(false)}>
          Keep shooting
        </button>
      </div>
    );
  } else {
    action = (
      <button type="button" className="hs4-done" onClick={() => setPicking(true)}>
        <Icon name="check" size={16} />
        Shoot done
      </button>
    );
  }

  return (
    <section className="hs3 shooting" aria-live="polite">
      <div className="hs3-stage" key={wrappedAt ? "wrapped" : "live"}>
        <div className="hs4-live">
          <div className="hs4-top">
            {wrappedAt ? (
              <span className="hs4-rec done">
                <Icon name="check" size={11} /> SHOOT DONE
              </span>
            ) : (
              <span className="hs4-rec">
                <i aria-hidden /> LIVE
              </span>
            )}
            {startedClock ? <small>Started {startedClock}</small> : null}
          </div>
          <strong className="hs4-timer" aria-label={`Shot for ${timer}`}>
            {timer}
          </strong>
          <small className="hs4-with">
            {b.deliverable || "Shoot"} with {peer}
            {wrappedAt && b.contentDueAt && !handedOver ? ` · content due ${dueLabel(b.contentDueAt)}` : ""}
          </small>
          {action}
        </div>
        {error && <p className="booking-error">{error}</p>}
        {role === "creator" ? (
          <ol className="hs4-next">
            <li className={wrappedAt ? "done" : "now"}>Tap Shoot done</li>
            <li className={wrappedAt ? "now" : ""}>
              {peer} confirms · {formatInr(m?.tokenRelease ?? 0)} to you
            </li>
            <li>
              {plan.step} · rest of {formatInr(m?.payout ?? b.creatorFee ?? 0)}
            </li>
          </ol>
        ) : (
          <PayParts booking={b} />
        )}
      </div>
    </section>
  );
}

/** After the shoot is confirmed: the content arrives by its due date, the brand approves (or asks for one change). */
function ContentStage({ booking: b, role, peer, onBooking }: { booking: Booking; role: Role; peer: string; onBooking: (b: Booking) => void }) {
  const now = useNow(30_000);
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [panel, setPanel] = useState<"" | "changes" | "issue">("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const plan = CONTENT_PLAN[b.contentPlan || "creator"];
  const m = b.money;
  const delivered = b.status === "delivered";
  const revisionsLeft = (b.revisionsIncluded ?? 1) - (b.revisionsUsed ?? 0);
  const direct = b.balanceMode === "direct";
  const dueMs = b.contentDueAt ? Date.parse(b.contentDueAt) - now : null;
  const late = dueMs != null && dueMs < 0;
  const autoLeft = b.autoApproveAt ? spanLabel(Date.parse(b.autoApproveAt) - now) : "72h";

  const act = async (label: string, fn: () => Promise<{ booking: Booking }>) => {
    setBusy(label);
    setError("");
    try {
      onBooking((await fn()).booking);
      setPanel("");
      setText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy("");
    }
  };
  const validLink = /^https?:\/\/\S+$/i.test(link.trim());

  const due =
    dueMs == null || delivered ? null : (
      <p className={`content-due ${late ? "late" : dueMs < 3 * 60 * 60 * 1000 ? "soon" : ""}`}>
        <Icon name="clock" size={13} />
        <span>
          {late ? `Late by ${spanLabel(dueMs)}` : `Due ${dueLabel(b.contentDueAt)}`}
          {!late && <em> · in {spanLabel(dueMs)}</em>}
        </span>
      </p>
    );

  const textPanel = (kind: "changes" | "issue") => (
    <div className="content-changes">
      <textarea
        rows={3}
        placeholder={kind === "changes" ? `What should ${peer} change?` : "What went wrong?"}
        aria-label={kind === "changes" ? "Changes" : "Issue"}
        maxLength={600}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="content-changes-row">
        <button type="button" className="hs3-link" onClick={() => setPanel("")}>
          Cancel
        </button>
        <button
          type="button"
          className="content-send"
          disabled={!!busy || !text.trim()}
          onClick={() =>
            void act(kind, () =>
              kind === "changes"
                ? api.bookingAction(b.id, "revision", { note: text.trim() })
                : api.bookingAction(b.id, "dispute", { reason: text.trim() }),
            )
          }
        >
          {busy === kind ? "Sending…" : kind === "changes" ? "Send changes" : "Send to support"}
        </button>
      </div>
    </div>
  );

  let body: ReactNode;
  if (role === "creator" && !delivered) {
    body = (
      <div className="hs3-stage" key="deliver">
        <p className="hs3-confirmed">
          <Icon name="check" size={12} /> Shoot confirmed · {formatInr(m?.tokenRelease ?? 0)} released to you
        </p>
        <p className="hs3-ask">{b.revisionNote ? "Changes requested" : plan.creatorAsk}</p>
        <p className="hs3-copy">{b.revisionNote ? `“${b.revisionNote}” — send the updated version.` : plan.creatorCopy(peer)}</p>
        {due}
        <label className="content-field">
          <Icon name="link" size={15} />
          <input
            type="url"
            inputMode="url"
            placeholder="Paste the link · https://"
            aria-label={plan.field}
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setError("");
            }}
          />
        </label>
        <button
          type="button"
          className="hs3-primary"
          disabled={!!busy || !validLink}
          onClick={() => void act("deliver", () => api.bookingAction(b.id, "deliver", { link: link.trim() }))}
        >
          {busy === "deliver" ? "Sending…" : `Send to ${peer}`} {!busy && <Icon name="arrow" size={15} />}
        </button>
      </div>
    );
  } else if (role === "creator") {
    body = (
      <div className="hs3-stage" key="sent">
        <p className="hs3-confirmed">
          <Icon name="check" size={12} /> Sent to {peer}
        </p>
        <p className="hs3-ask">Waiting for approval</p>
        <p className="hs3-copy">
          The rest of your {formatInr(m?.payout ?? 0)} is released when {peer} approves — or automatically in {autoLeft}.
        </p>
        {b.delivery?.link && (
          <a className="content-link" href={b.delivery.link} target="_blank" rel="noreferrer">
            <Icon name="link" size={14} /> <span>{b.delivery.link}</span>
          </a>
        )}
      </div>
    );
  } else if (!delivered) {
    body = (
      <div className="hs3-stage" key={late ? "late" : "wait"}>
        <p className="hs3-confirmed">
          <Icon name="check" size={12} /> Shoot confirmed · {formatInr(m?.shootPayment ?? 0)} held
        </p>
        <p className="hs3-ask">{late ? "The content is late" : b.revisionNote ? "Changes sent" : "Content is on the way"}</p>
        <p className="hs3-copy">
          {late
            ? `Give ${peer} more time, or report it — Orbitly support can return the held ${formatInr(m?.shootPayment ?? 0)}.`
            : b.revisionNote
              ? `You asked: “${b.revisionNote}”. ${peer} will send the updated version here.`
              : `${plan.brandWait(peer)}.`}
        </p>
        {due}
        {late ? (
          panel === "issue" ? (
            textPanel("issue")
          ) : (
            <>
              <button type="button" className="hs3-primary" disabled={!!busy || (b.dueExtensions ?? 0) >= 3} onClick={() => void act("extend", () => api.bookingAction(b.id, "extend-due"))}>
                <Icon name="clock" size={15} />
                {busy === "extend" ? "Updating…" : "Give 1 more day"}
              </button>
              <button type="button" className="hs3-link" disabled={!!busy} onClick={() => setPanel("issue")}>
                Report an issue
              </button>
            </>
          )
        ) : null}
        <PayParts booking={b} />
      </div>
    );
  } else {
    body = (
      <div className="hs3-stage" key="review">
        <p className="hs3-ask">Review the content</p>
        <p className="hs3-copy">Approve to pay the last {formatInr(m?.balanceDue ?? 0)}. It auto-approves in {autoLeft} if you don't respond.</p>
        {b.delivery?.link && (
          <a className="content-link" href={b.delivery.link} target="_blank" rel="noreferrer">
            <Icon name="link" size={14} /> <span>{b.delivery.link}</span>
          </a>
        )}
        {b.delivery?.note && <p className="content-quote">“{b.delivery.note}”</p>}
        <button type="button" className="hs3-primary" disabled={!!busy} onClick={() => void act("approve", () => api.bookingAction(b.id, "approve"))}>
          <Icon name="check" size={15} />
          {busy === "approve" ? "Approving…" : direct ? `Approve · I paid ${peer} directly` : `Approve & pay ${formatInr(m?.balanceDue ?? 0)}`}
        </button>
        <button
          type="button"
          className="hs3-link"
          disabled={!!busy}
          onClick={() => void act("mode", () => api.bookingAction(b.id, "balance-mode", { mode: direct ? "app" : "direct" }))}
        >
          <Icon name="wallet" size={12} /> {direct ? "Pay through Orbitly instead" : `Paid ${peer} directly instead?`}
        </button>
        {panel === "changes" ? (
          textPanel("changes")
        ) : (
          <button type="button" className="hs3-link" disabled={revisionsLeft <= 0 || !!busy} onClick={() => setPanel("changes")}>
            {revisionsLeft > 0 ? `Request changes · ${revisionsLeft} left` : "No changes left"}
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="hs3 end content" aria-live="polite">
      <header className="hs3-head">
        <small>CONTENT · {plan.label}</small>
        <div className="hs3-progress" aria-label={delivered ? "Content sent, review next" : "Content next"}>
          <i className={delivered ? "on" : "now"} />
          <i className={delivered ? "now" : ""} />
        </div>
      </header>
      {body}
      {error && <p className="booking-error">{error}</p>}
      <p className="hs3-foot">
        <Icon name="shield" size={11} />
        <span>{revisionsLeft > 0 ? "1 round of changes included · " : ""}auto-approves 72h after it's sent</span>
      </p>
    </section>
  );
}
