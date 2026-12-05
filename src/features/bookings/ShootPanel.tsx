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
      <section className="ob-hs done" aria-live="polite">
        <div className="ob-hs-head">
          <span className="ob-hs-badge done">
            <Icon name="check" size={13} />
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
        <p className="ob-hs-sub">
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

  const submit = async () => {
    setBusy("enter");
    setError("");
    try {
      const { booking } = await api.enterShootCode(b.id, code);
      update(booking);
      setCode("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "That code didn't work");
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

  const mine = (
    <li className={`ob-hs-step ${h.theyEntered ? "ok" : ""}`} key="mine">
      <div className="ob-hs-step-head">
        <span>{h.theyEntered ? <Icon name="check" size={11} /> : role === "creator" ? 1 : 2}</span>
        <p>
          <strong>Your {isEnd ? "end" : "start"} code</strong>
          <small>{h.theyEntered ? `${peer} entered it` : `Read it out to ${peer}`}</small>
        </p>
      </div>
      <div className={`ob-otp-code ob-hs-code ${h.theyEntered ? "used" : ""}`} aria-label={`Your code ${h.myCode.split("").join(" ")}`}>
        {h.myCode.split("").map((d, i) => (
          <span key={`${h.myCode}-${i}`}>{d}</span>
        ))}
      </div>
      {!h.theyEntered && (
        <button className="ob-link" type="button" disabled={!!busy} onClick={() => void refresh()}>
          {busy === "refresh" ? "Making a new code…" : "Get a new code"}
        </button>
      )}
    </li>
  );

  const theirs = (
    <li className={`ob-hs-step ${h.iEntered ? "ok" : ""}`} key="theirs">
      <div className="ob-hs-step-head">
        <span>{h.iEntered ? <Icon name="check" size={11} /> : role === "creator" ? 2 : 1}</span>
        <p>
          <strong>
            {peer}'s {isEnd ? "end" : "start"} code
          </strong>
          <small>{h.iEntered ? "You entered it" : `Ask ${peer} to read theirs to you`}</small>
        </p>
      </div>
      {!h.iEntered && (
        <>
          <div className="ob-otp-entry">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="••••••"
              value={code}
              aria-label={`${peer}'s ${isEnd ? "end" : "start"} code`}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && code.length === 6) void submit();
              }}
            />
            <button className="apply-button" type="button" disabled={code.length < 6 || !!busy} onClick={() => void submit()}>
              {busy === "enter" ? "Checking…" : "Confirm"}
            </button>
          </div>
          {error ? (
            <p className="booking-error">{error}</p>
          ) : h.attemptsLeft < 5 ? (
            <p className="ob-small">{h.attemptsLeft} tries left</p>
          ) : null}
        </>
      )}
    </li>
  );

  return (
    <section className={`ob-hs ${isEnd ? "end" : "start"}`} aria-live="polite">
      <div className="ob-hs-head">
        <span className="ob-hs-badge">
          <Icon name={isEnd ? "check" : "camera"} size={13} />
        </span>
        <div>
          <small>{isEnd ? "END OF SHOOT" : "START OF SHOOT"}</small>
          <strong>{isEnd ? "Swap end codes" : "Swap start codes"}</strong>
        </div>
        <em className={both ? "ok" : ""}>{(h.iEntered ? 1 : 0) + (h.theyEntered ? 1 : 0)}/2</em>
      </div>
      <p className="ob-hs-sub">
        {isEnd
          ? role === "brand"
            ? b.balanceMode === "direct"
              ? `When the shoot is done, pay ${peer} ${formatInr(m?.balanceDue ?? 0)} directly and swap codes to close it.`
              : `When the shoot is done, swap codes with ${peer}. The ${formatInr(m?.balanceDue ?? 0)} balance is charged when both match.`
            : b.balanceMode === "direct"
              ? `${b.brandName || "The brand"} will pay you ${formatInr(m?.balanceDue ?? 0)} directly. Swap codes once you've received it.`
              : `When the shoot is done, swap codes with ${peer}. Your ${formatInr(m?.payout ?? 0)} payout is released when both match.`
          : `Meet ${peer} in person and swap codes. The shoot starts when both codes match.`}
      </p>
      {isEnd && <BalanceMode booking={b} role={role} onBooking={update} />}
      <ol className="ob-hs-steps">{role === "creator" ? [mine, theirs] : [theirs, mine]}</ol>
      {error && h.iEntered && <p className="booking-error">{error}</p>}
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
