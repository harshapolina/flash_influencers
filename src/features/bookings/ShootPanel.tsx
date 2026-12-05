import { useCallback, useEffect, useRef, useState } from "react";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { Booking } from "../../types";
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
 * Both start codes → shoot starts. Both end codes → shoot ends, the balance is charged and the creator paid.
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
  const [busy, setBusy] = useState<"" | "enter" | "refresh">("");
  const [error, setError] = useState("");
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
            <small>SHOOT COMPLETE</small>
            <strong>
              {b.balanceMode === "direct"
                ? role === "brand"
                  ? `${formatInr(m?.direct ?? 0)} paid directly`
                  : `${formatInr(m?.direct ?? 0)} received directly`
                : role === "brand"
                  ? `${formatInr(m?.balance ?? 0)} balance charged`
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

  const h = b.handshake;
  if (!h || !["accepted", "in_progress"].includes(b.status)) return null;

  const isEnd = h.phase === "end";
  const both = h.iEntered && h.theyEntered;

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

  const confirmed = (h.iEntered ? 1 : 0) + (h.theyEntered ? 1 : 0);

  const mine = (
    <div className={`hs2-card ${h.theyEntered ? "ok" : ""}`} key="mine">
      <div className="hs2-card-top">
        <span>Your code</span>
        {h.theyEntered ? (
          <em className="hs2-tag ok">
            <Icon name="check" size={11} /> Entered by {peer}
          </em>
        ) : (
          <button type="button" className="hs2-refresh" disabled={!!busy} onClick={() => void refresh()}>
            <Icon name="clock" size={12} /> {busy === "refresh" ? "Making…" : "New code"}
          </button>
        )}
      </div>
      <div className={`hs2-digits ${h.theyEntered ? "used" : ""}`} aria-label={`Your code ${h.myCode.split("").join(" ")}`}>
        {h.myCode.split("").map((d, i) => (
          <span key={`${h.myCode}-${i}`}>{d}</span>
        ))}
      </div>
      {!h.theyEntered && <p className="hs2-hint">Read this out to {peer}. They type it on their phone.</p>}
    </div>
  );

  const theirs = (
    <div className={`hs2-card ${h.iEntered ? "ok" : ""}`} key="theirs">
      <div className="hs2-card-top">
        <span>{peer}'s code</span>
        {h.iEntered && (
          <em className="hs2-tag ok">
            <Icon name="check" size={11} /> Confirmed
          </em>
        )}
      </div>
      {!h.iEntered && (
        <>
          <label className={`hs2-boxes ${error ? "bad" : ""}`}>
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
          <p className={`hs2-hint ${error ? "bad" : ""}`}>
            {error || (busy === "enter" ? "Checking…" : h.attemptsLeft < 5 ? `Ask ${peer} for their code · ${h.attemptsLeft} tries left` : `Ask ${peer} to read their code to you`)}
          </p>
        </>
      )}
    </div>
  );

  return (
    <section className={`hs2 ${isEnd ? "end" : "start"}`} aria-live="polite">
      <header className="hs2-head">
        <div>
          <small>STEP {isEnd ? 2 : 1} OF 2</small>
          <strong>{isEnd ? "Finish the shoot" : "Start the shoot"}</strong>
        </div>
        <span className={`hs2-count ${both ? "ok" : ""}`}>
          <i className={confirmed > 0 ? "on" : ""} />
          <i className={confirmed > 1 ? "on" : ""} />
          {confirmed}/2
        </span>
      </header>
      <p className="hs2-sub">
        {isEnd
          ? role === "brand"
            ? b.balanceMode === "direct"
              ? `Pay ${peer} ${formatInr(m?.balanceDue ?? 0)} directly, then swap codes to close the booking.`
              : `Swap codes when the shoot is done. The ${formatInr(m?.balanceDue ?? 0)} balance is charged when both match.`
            : b.balanceMode === "direct"
              ? `${b.brandName || "The brand"} pays you ${formatInr(m?.balanceDue ?? 0)} directly. Swap codes once you've received it.`
              : `Swap codes when the shoot is done. Your ${formatInr(m?.payout ?? 0)} payout is released when both match.`
          : `Meet ${peer} and swap codes. The shoot starts when both match.`}
      </p>
      {isEnd && <BalanceMode booking={b} role={role} onBooking={update} />}
      <div className="hs2-cards">{role === "creator" ? [mine, theirs] : [theirs, mine]}</div>
      {error && h.iEntered && <p className="booking-error">{error}</p>}
      <p className="hs2-foot">
        <Icon name="shield" size={11} />
        {both
          ? "Both codes matched"
          : h.iEntered
            ? `Waiting for ${peer} to enter your code`
            : h.theyEntered
              ? `${peer} has your code · enter theirs to continue`
              : "Codes prove you met in person. Never share them in chat."}
      </p>
    </section>
  );
}

/**
 * How the brand settles the balance: through Orbitly (charged when the end codes match), or paid to the
 * creator directly. Direct payment means Orbitly keeps its fees from the token; if that doesn't cover the
 * commission, the creator's wallet goes into minus until they clear it.
 */
function BalanceMode({ booking: b, role, onBooking }: { booking: Booking; role: Role; onBooking: (b: Booking) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mode = b.balanceMode ?? "app";
  const balance = b.money?.balanceDue ?? 0;
  if (balance <= 0) return null;
  const set = async (next: "app" | "direct") => {
    if (next === mode) return;
    setBusy(true);
    setError("");
    try {
      onBooking((await api.bookingAction(b.id, "balance-mode", { mode: next })).booking);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change how you pay");
    } finally {
      setBusy(false);
    }
  };
  if (role === "creator")
    return mode === "direct" ? (
      <p className="ob-paymode-note">
        <Icon name="wallet" size={12} /> Paid directly: Orbitly keeps its fees from the token, so your commission may show as dues in Earnings.
      </p>
    ) : null;
  return (
    <div className="ob-paymode" role="radiogroup" aria-label="How to pay the balance">
      <small>PAY THE {formatInr(balance)} BALANCE</small>
      <div>
        <button type="button" role="radio" aria-checked={mode === "app"} className={mode === "app" ? "on" : ""} disabled={busy} onClick={() => void set("app")}>
          <Icon name="shield" size={13} />
          <span>
            <b>Through Orbitly</b>
            <em>Charged when codes match</em>
          </span>
        </button>
        <button type="button" role="radio" aria-checked={mode === "direct"} className={mode === "direct" ? "on" : ""} disabled={busy} onClick={() => void set("direct")}>
          <Icon name="wallet" size={13} />
          <span>
            <b>Pay creator directly</b>
            <em>Cash or UPI to them</em>
          </span>
        </button>
      </div>
      {error ? <p className="booking-error">{error}</p> : null}
    </div>
  );
}
