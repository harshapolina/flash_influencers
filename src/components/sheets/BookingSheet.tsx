import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { addIstDays, formatIstLabel, startOfIstDay, toIstIsoDate } from "../../lib/istDate";
import { distanceKm, formatDistance, type AppLocation } from "../../lib/location";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import { useAppStore } from "../../store/AppStore";
import { DemoCheckout, type PayMethod } from "../../features/bookings/DemoCheckout";
import { AccuracyChip, PreciseLocationSheet } from "../../features/bookings/PreciseLocationSheet";
import "../../features/bookings/bookings.css";
import type { BookingQuote, BookingType, ContentPlan, Creator } from "../../types";

function scheduledDateChoices() {
  const today = startOfIstDay();
  return [1, 3, 7].map((offset) => {
    const date = addIstDays(today, offset);
    return { iso: toIstIsoDate(date), label: formatIstLabel(date) };
  });
}

export type BookingSheetPayload = {
  deliverable: string;
  price: number;
  date: string;
  time?: string;
  brief?: string;
  /** Extra creators who get the same request — the first to accept wins. */
  creatorIds?: number[];
  location: string;
  bookingType: BookingType;
  multiplier: number;
  offerAmount?: number;
  geo?: { lat: number; lon: number };
  paymentMethod?: PayMethod;
  contentPlan?: ContentPlan;
};

/** Where the finished content goes: the brand picks this when booking. */
const CONTENT_PLANS: { id: ContentPlan; title: string; note: string }[] = [
  { id: "creator", title: "Creator's page", note: "Posted as a collab" },
  { id: "brand", title: "Brand's page", note: "Edited video for you" },
  { id: "raw", title: "Raw footage", note: "You edit it" },
];

const FALLBACK_FEE_RATE = 0.08;
const TIME_CHOICES = ["10:00", "12:00", "15:00", "17:30"];
/** Quick offers as a discount off the listed price; 0 means the listed price itself. */
const OFFER_STEPS = [10, 15, 20, 0];
const REQUIREMENT_CHIPS = ["Face on camera", "Bring 2 outfits", "Product provided", "Raw footage too", "Trending audio"];
const MAX_EXTRA_CREATORS = 3;

const timeLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export function BookingSheet({
  creator,
  successId,
  bookingType = "scheduled",
  onSuccess,
  onClose,
}: {
  creator: Creator;
  successId: string | null;
  bookingType?: BookingType;
  onSuccess: (payload: BookingSheetPayload) => void | Promise<void>;
  onClose: () => void;
}) {
  useOrbitOverlay();
  const { state } = useAppStore();
  const dateChoices = useMemo(() => scheduledDateChoices(), []);
  const todayIso = useMemo(() => toIstIsoDate(), []);
  const [deliverable, setDeliverable] = useState<"reel" | "bundle">("reel");
  const [contentPlan, setContentPlan] = useState<ContentPlan>("creator");
  const [dateIso, setDateIso] = useState(
    bookingType === "instant" ? todayIso : dateChoices[0]?.iso || todayIso,
  );
  const [remote, setRemote] = useState(false);
  const [spot, setSpot] = useState<AppLocation | null>(state.location);
  const [spotOpen, setSpotOpen] = useState(false);
  const [time, setTime] = useState(bookingType === "instant" ? "" : "12:00");
  const [brief, setBrief] = useState("");
  const [extraIds, setExtraIds] = useState<number[]>([]);
  const [offerOn, setOfferOn] = useState(false);
  const [offer, setOffer] = useState("");
  const [quote, setQuote] = useState<BookingQuote | null>(null);
  const [paying, setPaying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const firstName = creator.name.split(" ")[0];
  // Similar creators the brand can add to the same request: same niche first, then same city.
  const similar = useMemo(() => {
    const others = state.creatorsCache.filter((c) => c.id !== creator.id && c.priceValue > 0);
    const score = (c: Creator) => (c.niche === creator.niche ? 2 : 0) + (c.city === creator.city ? 1 : 0);
    return others
      .filter((c) => score(c) > 0)
      .sort((a, b) => score(b) - score(a) || Math.abs(a.priceValue - creator.priceValue) - Math.abs(b.priceValue - creator.priceValue))
      .slice(0, 6);
  }, [state.creatorsCache, creator]);
  const toggleExtra = (id: number) =>
    setExtraIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length < MAX_EXTRA_CREATORS ? [...ids, id] : ids));
  const addChip = (chip: string) =>
    setBrief((b) => (b.toLowerCase().includes(chip.toLowerCase()) ? b : b.trim() ? `${b.trim()}\n• ${chip}` : `• ${chip}`));
  const multiplier = deliverable === "bundle" ? 1.5 : 1;
  const listPrice = Math.round(creator.priceValue * multiplier);
  const offerAmount = offerOn ? Number(offer.replace(/\D/g, "")) || 0 : 0;
  // The creator's own minimum if they set one, otherwise half the listed price (matches the server).
  const minOffer = creator.minPrice
    ? Math.min(Math.round(creator.minPrice * multiplier), listPrice)
    : Math.ceil(listPrice * 0.5);
  const offerError = offerOn && offerAmount < minOffer ? `Minimum offer is ${formatInr(minOffer)}` : "";
  const deliverableTitle = deliverable === "reel" ? "Instagram Reel" : "Reel + 3 Stories";
  const dateLabel =
    bookingType === "instant"
      ? "Today"
      : dateChoices.find((choice) => choice.iso === dateIso)?.label || formatIstLabel(startOfIstDay());
  const creatorKm =
    spot && typeof creator.lat === "number" && typeof creator.lon === "number"
      ? distanceKm(spot, { lat: creator.lat, lon: creator.lon })
      : null;

  // The fee tier depends on how many bookings this brand already completed with the creator, so ask the server.
  const fee = offerOn ? offerAmount : listPrice;
  useEffect(() => {
    if (!fee) return;
    let live = true;
    const t = window.setTimeout(() => {
      api
        .bookingQuote(creator.id, fee)
        .then(({ quote: q }) => live && setQuote(q))
        .catch(() => live && setQuote(null));
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [creator.id, fee]);

  const fresh = quote && quote.creatorFee === fee ? quote : null;
  const feeRate = fresh?.brandFeeRate ?? FALLBACK_FEE_RATE;
  const total = fresh ? fresh.total : fee + Math.round(fee * feeRate);
  const token = fresh ? fresh.token : Math.round(total * 0.2);
  /** Second of the three parts: 40%, held when the brand confirms the shoot (same rounding as the server). */
  const shootPart = Math.max(0, Math.round(total * 0.6) - token);
  // Say why Reserve can't be tapped instead of leaving a silently disabled button.
  const blocker = offerOn && !offerAmount
    ? "Enter your offer"
    : offerError
      ? `Offer at least ${formatInr(minOffer)}`
      : !remote && !spot
        ? "Set the shoot spot to continue"
        : "";

  const submit = async (paymentMethod: PayMethod) => {
    setSubmitting(true);
    setError("");
    try {
      await onSuccess({
        deliverable: deliverableTitle,
        price: total,
        date: bookingType === "instant" ? todayIso : dateIso,
        time: time || undefined,
        brief: brief.trim() || undefined,
        creatorIds: extraIds.length ? extraIds : undefined,
        location: remote
          ? "Remote"
          : [spot?.street, spot?.city].filter(Boolean).join(", ") || creator.city || "On-site",
        bookingType,
        multiplier,
        offerAmount: offerOn ? offerAmount : undefined,
        geo: !remote && spot ? { lat: spot.lat, lon: spot.lon } : undefined,
        paymentMethod,
        contentPlan,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send booking");
    } finally {
      setSubmitting(false);
      setPaying(false);
    }
  };

  if (successId) {
    return createPortal(
      <div className="sheet-layer">
        <div className="bottom-sheet booking-success">
          <div className="success-check">
            <Icon name="check" size={30} />
          </div>
          <h2>{offerOn ? "Offer sent" : "Request sent"}</h2>
          <p>
            {extraIds.length ? `Sent to ${firstName} and ${extraIds.length} more — the first to accept gets it. ` : ""}
            {extraIds.length ? "They have" : `${firstName} has`} {bookingType === "instant" ? "15 minutes" : "24 hours"} to respond. Your {formatInr(token)}{" "}
            token is held safely and refunded in full if they decline or don't reply.
          </p>
          <div>
            <span>BOOKING ID</span>
            <strong>#{successId}</strong>
          </div>
          <button className="apply-button" type="button" onClick={onClose}>
            View booking
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet booking-sheet ob-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span>BOOK CREATOR · 1 OF 2</span>
            <h2>Build your booking</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <div className="book-person">
          <img src={creator.image} alt="" />
          <p>
            <strong>{creator.name}</strong>
            <small>
              {creator.handle}
              {bookingType === "instant" ? " · Instant" : " · Scheduled"}
            </small>
          </p>
          <span>
            <Icon name="star" fill size={12} />
            4.9
          </span>
        </div>
        <label>SELECT DELIVERABLE</label>
        <button
          type="button"
          className={`deliverable ${deliverable === "reel" ? "active" : ""}`}
          onClick={() => setDeliverable("reel")}
        >
          <i />
          <p>
            <strong>Instagram Reel</strong>
            <small>Up to 60 sec · 1 revision</small>
          </p>
          <b>{formatInr(Math.round(creator.priceValue))}</b>
        </button>
        <button
          type="button"
          className={`deliverable ${deliverable === "bundle" ? "active" : ""}`}
          onClick={() => setDeliverable("bundle")}
        >
          <i />
          <p>
            <strong>Reel + 3 Stories</strong>
            <small>Campaign bundle · 1 revision</small>
          </p>
          <b>{formatInr(Math.round(creator.priceValue * 1.5))}</b>
        </button>
        <label>WHERE IT'S POSTED</label>
        <div className="post-plan" role="radiogroup" aria-label="Where the content is posted">
          {CONTENT_PLANS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={contentPlan === p.id}
              className={`post-plan-option ${contentPlan === p.id ? "active" : ""}`}
              onClick={() => setContentPlan(p.id)}
            >
              <i />
              <strong>{p.title}</strong>
              <small>{p.note}</small>
            </button>
          ))}
        </div>

        <section className={`ob-offer ${offerOn ? "on" : ""}`}>
          <button
            type="button"
            className="ob-offer-head"
            role="switch"
            aria-checked={offerOn}
            onClick={() => {
              if (!offerOn && !offer) setOffer(String(Math.round(listPrice * 0.9)));
              setOfferOn((v) => !v);
            }}
          >
            <span className="ob-offer-icon">
              <Icon name="message" size={15} />
            </span>
            <span className="ob-offer-title">
              <strong>Make an offer</strong>
              <small>{offerOn ? `${firstName} can accept or counter in chat` : `Propose your own price instead of ${formatInr(listPrice)}`}</small>
            </span>
            <span className="ob-switch" aria-hidden="true">
              <i />
            </span>
          </button>
          {offerOn && (
            <div className="ob-offer-body">
              <div className={`ob-offer-field ${offerError ? "invalid" : ""}`}>
                <span>₹</span>
                <input
                  inputMode="numeric"
                  aria-label="Your offer"
                  aria-invalid={Boolean(offerError)}
                  value={offerAmount ? offerAmount.toLocaleString("en-IN") : ""}
                  onChange={(e) => setOffer(e.target.value.replace(/\D/g, "").slice(0, 7))}
                />
                {offerAmount && offerAmount !== listPrice ? (
                  <em className={offerError ? "bad" : offerAmount < listPrice ? "down" : "up"}>
                    {offerAmount < listPrice ? "−" : "+"}
                    {Math.round((Math.abs(listPrice - offerAmount) / listPrice) * 100)}% vs list
                  </em>
                ) : null}
              </div>
              <div className="ob-offer-quick" role="group" aria-label="Quick offer">
                {OFFER_STEPS.map((pct) => {
                  const value = Math.round((listPrice * (100 - pct)) / 100);
                  return (
                    <button key={pct} type="button" className={offerAmount === value ? "on" : ""} onClick={() => setOffer(String(value))}>
                      {pct ? `−${pct}%` : "List price"}
                    </button>
                  );
                })}
              </div>
              <p className={`ob-offer-hint ${offerError ? "error" : ""}`}>
                {offerError
                  ? `${offerError} — half the listed price`
                  : `Listed at ${formatInr(listPrice)} · minimum ${formatInr(minOffer)}`}
              </p>
            </div>
          )}
        </section>

        <div className="date-location">
          <button
            type="button"
            onClick={() => {
              if (bookingType === "instant") {
                setDateIso(todayIso);
                return;
              }
              setDateIso((current) => {
                const index = dateChoices.findIndex((choice) => choice.iso === current);
                const next = dateChoices[(index + 1) % dateChoices.length];
                return next?.iso || current;
              });
            }}
          >
            <span>CAMPAIGN DATE</span>
            <strong>
              <Icon name="calendar" size={15} />
              {dateLabel}
            </strong>
          </button>
          <button type="button" onClick={() => setRemote((r) => !r)}>
            <span>FORMAT</span>
            <strong>
              <Icon name={remote ? "briefcase" : "camera"} size={15} />
              {remote ? "Remote" : "On-site"}
            </strong>
          </button>
        </div>

        <label>{bookingType === "instant" ? "ARRIVAL TIME" : "SHOOT TIME"}</label>
        <div className="ob-time-row" role="radiogroup" aria-label="Shoot time">
          {bookingType === "instant" && (
            <button type="button" role="radio" aria-checked={!time} className={!time ? "on" : ""} onClick={() => setTime("")}>
              As soon as possible
            </button>
          )}
          {TIME_CHOICES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={time === t} className={time === t ? "on" : ""} onClick={() => setTime(t)}>
              {timeLabel(t)}
            </button>
          ))}
          <label className={`ob-time-custom ${time && !TIME_CHOICES.includes(time) ? "on" : ""}`}>
            <Icon name="clock" size={13} />
            <input type="time" aria-label="Pick another time" value={TIME_CHOICES.includes(time) ? "" : time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>

        <label>CAMPAIGN REQUIREMENTS</label>
        <textarea
          className="ob-textarea"
          rows={3}
          maxLength={1000}
          placeholder={`What should ${firstName} know? Look, script, product, dos and don'ts…`}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
        />
        <div className="ob-chip-row">
          {REQUIREMENT_CHIPS.map((chip) => (
            <button key={chip} type="button" className="ob-chip" onClick={() => addChip(chip)}>
              + {chip}
            </button>
          ))}
        </div>

        {!remote && (
          <>
            <label>SHOOT SPOT</label>
            <button type="button" className="ob-spot" onClick={() => setSpotOpen(true)}>
              <Icon name="pin" size={16} />
              <p>
                <strong>{spot ? spot.street || spot.label : "Set the exact shoot spot"}</strong>
                <small>
                  {spot
                    ? creatorKm != null
                      ? `${formatDistance(creatorKm)} from ${firstName} · check-in within 150 m`
                      : `${spot.lat.toFixed(5)}, ${spot.lon.toFixed(5)} · check-in within 150 m`
                    : "The creator checks in against this pin on the day"}
                </small>
              </p>
              {spot ? <AccuracyChip location={spot} /> : <em>Set</em>}
            </button>
          </>
        )}

        {similar.length > 0 && (
          <div className="ob-group">
            <div className="ob-group-head">
              <span>
                <strong>Send to more creators</strong>
                <small>Same request, one token. The first to accept gets the booking — the rest close automatically.</small>
              </span>
              {extraIds.length > 0 && <em>+{extraIds.length}</em>}
            </div>
            <div className="ob-group-list">
              {similar.map((c) => {
                const on = extraIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`ob-group-pick ${on ? "on" : ""}`}
                    aria-pressed={on}
                    disabled={!on && extraIds.length >= MAX_EXTRA_CREATORS}
                    onClick={() => toggleExtra(c.id)}
                  >
                    {c.image ? <img src={c.image} alt="" onError={(e) => (e.currentTarget.style.visibility = "hidden")} /> : <span className="ob-group-initial">{c.name.slice(0, 1).toUpperCase()}</span>}
                    <b>{c.name.split(" ")[0]}</b>
                    <small>{formatInr(Math.round(c.priceValue * multiplier))}</small>
                    <i>{on ? <Icon name="check" size={10} /> : "+"}</i>
                  </button>
                );
              })}
            </div>
            {extraIds.length > 0 && (
              <p className="ob-small">
                {offerOn ? `Your ${formatInr(offerAmount)} offer goes to everyone.` : "Each creator is booked at their own listed price."} The token
                is trued up to the price of whoever accepts.
              </p>
            )}
          </div>
        )}

        <div className="ob-breakdown">
          <div className="ob-line">
            <span>Creator fee{offerOn ? " (your offer)" : ""}</span>
            <b>{formatInr(fee)}</b>
          </div>
          <div className="ob-line">
            <span>
              Platform fee ({Math.round(feeRate * 100)}%)
              {fresh && fresh.completedTogether > 0 ? " · repeat discount" : ""}
            </span>
            <b>{formatInr(total - fee)}</b>
          </div>
          <div className="ob-line strong">
            <span>Pay now · 20% token</span>
            <b>{formatInr(token)}</b>
          </div>
          {remote ? (
            <div className="ob-line">
              <span>Balance after you approve the content</span>
              <b>{formatInr(total - token)}</b>
            </div>
          ) : (
            <>
              <div className="ob-line">
                <span>When the shoot ends · 40%</span>
                <b>{formatInr(shootPart)}</b>
              </div>
              <div className="ob-line">
                <span>After you approve the content · 40%</span>
                <b>{formatInr(total - token - shootPart)}</b>
              </div>
            </>
          )}
        </div>
        {error ? <p className="booking-error">{error}</p> : null}
        <button
          className="apply-button"
          type="button"
          disabled={submitting || Boolean(blocker)}
          onClick={() => setPaying(true)}
        >
          {submitting ? "Sending…" : blocker || `Reserve · pay ${formatInr(token)}`}{" "}
          {!submitting && !blocker && <Icon name="arrow" size={16} />}
        </button>
        <p className="booking-note">
          <Icon name="shield" size={13} /> Token held by Orbitly · full refund if {firstName} declines or doesn't reply
        </p>
      </div>
      {spotOpen && (
        <PreciseLocationSheet
          current={spot}
          title="Shoot spot"
          subtitle="The creator checks in against this pin, so set the exact building or street."
          onSave={setSpot}
          onClose={() => setSpotOpen(false)}
        />
      )}
      {paying && (
        <DemoCheckout
          amount={token}
          title="Reserve with a 20% token"
          subtitle={
            remote
              ? `Held in escrow. The ${formatInr(total - token)} balance is charged only after you approve the content.`
              : `Held in escrow. ${formatInr(shootPart)} is due when the shoot ends and the last ${formatInr(total - token - shootPart)} only after you approve the content.`
          }
          onCancel={() => setPaying(false)}
          onPaid={submit}
        />
      )}
    </div>,
    document.body,
  );
}
