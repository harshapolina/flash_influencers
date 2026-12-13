import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { addIstDays, formatIstLabel, startOfIstDay, toIstIsoDate } from "../../lib/istDate";
import { distanceKm, formatDistance, type AppLocation } from "../../lib/location";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import { useBackHandler } from "../../lib/backButton";
import { useAppStore } from "../../store/AppStore";
import { DemoCheckout, type PayMethod } from "../../features/bookings/DemoCheckout";
import { AccuracyChip, PreciseLocationSheet } from "../../features/bookings/PreciseLocationSheet";
import { DeliverablePicker, DurationPicker, PaymentTypePicker, ReferencesField } from "../../features/bookings/BriefFields";
import { DURATION_CHOICES, deliverableSummary, hasSocialDeliverable, paymentTypeLabel, priceMultiplier } from "../../features/bookings/deliverables";
import { loadDraft, rememberSpot } from "../../features/bookings/bookingDraft";
import type { IconName } from "../../lib/icons";
import "../../features/bookings/bookings.css";
import type { BookingDeliverable, BookingQuote, BookingReference, BookingType, ContentPlan, Creator, PaymentType } from "../../types";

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
  durationMins?: number;
  deliverables?: BookingDeliverable[];
  paymentType?: PaymentType;
  barterDetails?: string;
  references?: BookingReference[];
  payAfterConfirm?: boolean;
};

/** Where the finished content goes: the brand picks this when booking. */
const CONTENT_PLANS: { id: ContentPlan; title: string; note: string; icon: IconName; detail: (name: string) => string }[] = [
  { id: "creator", title: "Creator's page", note: "Posted as a collab", icon: "instagram", detail: (n) => `${n} posts it on their page with you as collaborator` },
  { id: "brand", title: "Brand's page", note: "Edited video for you", icon: "briefcase", detail: (n) => `${n} sends you an edited video to post yourself` },
  { id: "raw", title: "Raw footage", note: "You edit it", icon: "camera", detail: (n) => `${n} hands over the raw clips — you edit them` },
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
  // Whatever the brand filled in on the Find Creators form carries over, so nothing is asked twice.
  const [draft] = useState(() => loadDraft());
  const [deliverables, setDeliverables] = useState<BookingDeliverable[]>(() =>
    draft?.deliverables?.length ? draft.deliverables : [{ type: "collab_reel", qty: 1 }],
  );
  const [paymentType, setPaymentType] = useState<PaymentType>(draft?.paymentType || "paid");
  const [barter, setBarter] = useState(draft?.barterDetails || "");
  const [references, setReferences] = useState<BookingReference[]>(draft?.references || []);
  const [contentPlan, setContentPlan] = useState<ContentPlan>(draft?.contentPlan || "creator");
  const draftDate = draft?.date && draft.date > todayIso ? draft.date : "";
  const dateOptions = useMemo(
    () =>
      draftDate && !dateChoices.some((c) => c.iso === draftDate)
        ? [{ iso: draftDate, label: formatIstLabel(new Date(`${draftDate}T00:00:00+05:30`)) }, ...dateChoices]
        : dateChoices,
    [draftDate, dateChoices],
  );
  const [dateIso, setDateIso] = useState(bookingType === "instant" ? todayIso : draftDate || dateChoices[0]?.iso || todayIso);
  const [remote, setRemote] = useState(Boolean(draft?.remote));
  const [spot, setSpot] = useState<AppLocation | null>(draft?.spot || state.location);
  const [spotOpen, setSpotOpen] = useState(false);
  const [time, setTime] = useState(bookingType === "instant" ? "" : draft?.time || "12:00");
  const [brief, setBrief] = useState(draft?.brief || "");
  const [duration, setDuration] = useState(draft?.durationMins || 60);
  const [extraIds, setExtraIds] = useState<number[]>([]);
  // Coming from the Book creators form, everything is already filled in: show it as one summary, editable on tap.
  const [editing, setEditing] = useState(!draft);
  // Editing a request from the summary is a step deeper: back returns to the summary, not out.
  const editingDraft = Boolean(draft) && editing;
  useBackHandler(() => setEditing(false), editingDraft);
  const [paying, setPaying] = useState(false);

  const barterOnly = paymentType === "barter";
  const multiplier = priceMultiplier(deliverables, creator);
  const listPrice = barterOnly ? 0 : Math.round(creator.priceValue * multiplier);
  // The creator's own minimum if they set one, otherwise half the listed price (matches the server).
  const minOffer = creator.minPrice ? Math.min(Math.round(creator.minPrice * multiplier), listPrice) : Math.ceil(listPrice * 0.5);
  // A per-creator budget below the list price starts as an opening offer (never below the creator's minimum).
  const perCreatorBudget = draft && draft.budget > 0 ? Math.round(draft.budget / Math.max(1, draft.count)) : 0;
  const [offerOn, setOfferOn] = useState(() => Boolean(perCreatorBudget && perCreatorBudget < listPrice));
  const [offer, setOffer] = useState(() => (perCreatorBudget && perCreatorBudget < listPrice ? String(Math.max(perCreatorBudget, minOffer)) : ""));
  const [quote, setQuote] = useState<BookingQuote | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const firstName = creator.name.split(" ")[0];
  const social = hasSocialDeliverable(deliverables);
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
  const offerAmount = offerOn && !barterOnly ? Number(offer.replace(/\D/g, "")) || 0 : 0;
  const offerError = offerOn && !barterOnly && offerAmount < minOffer ? `Minimum offer is ${formatInr(minOffer)}` : "";
  const deliverableTitle = deliverableSummary(deliverables) || "Content";
  const creatorKm =
    spot && typeof creator.lat === "number" && typeof creator.lon === "number"
      ? distanceKm(spot, { lat: creator.lat, lon: creator.lon })
      : null;

  // The fee tier depends on how many bookings this brand already completed with the creator, so ask the server.
  const fee = offerOn && !barterOnly ? offerAmount : listPrice;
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
  const total = fee ? (fresh ? fresh.total : fee + Math.round(fee * feeRate)) : 0;
  const token = fee ? (fresh ? fresh.token : Math.round(total * 0.2)) : 0;
  const gst = fresh?.gst ?? Math.round(((total - fee) * 0.18) / 1.18);
  /** Second of the three parts: 40%, held when the brand confirms the shoot (same rounding as the server). */
  const shootPart = Math.max(0, Math.round(total * 0.6) - token);
  // Say why the button can't be tapped instead of leaving a silently disabled button.
  const blocker = !deliverables.length
    ? "Pick what you need"
    : paymentType !== "paid" && !barter.trim()
      ? "Describe the barter"
      : offerOn && !barterOnly && !offerAmount
        ? "Enter your offer"
        : offerError
          ? `Offer at least ${formatInr(minOffer)}`
          : !remote && !spot
            ? "Set the shoot spot to continue"
            : "";

  const submit = async (paymentMethod?: PayMethod) => {
    setSubmitting(true);
    setError("");
    try {
      if (!remote && spot) rememberSpot(spot);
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
        offerAmount: offerOn && !barterOnly ? offerAmount : undefined,
        geo: !remote && spot ? { lat: spot.lat, lon: spot.lon } : undefined,
        contentPlan: social ? contentPlan : contentPlan === "creator" ? "brand" : contentPlan,
        durationMins: duration,
        deliverables,
        paymentType,
        barterDetails: paymentType !== "paid" ? barter.trim() : undefined,
        references: references.length ? references : undefined,
        paymentMethod,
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
            {extraIds.length ? "They have" : `${firstName} has`} {bookingType === "instant" ? "15 minutes" : "24 hours"} to respond.
            {token ? ` Your ${formatInr(token)} token is held safely and refunded in full if they decline or don't reply.` : ""}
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

  const planNote = CONTENT_PLANS.find((p) => p.id === contentPlan)?.detail(firstName) || "";
  let step = 0;
  const section = (title: string, hint: string | null, children: ReactNode, extra?: ReactNode) => {
    step += 1;
    return (
      <section className="bk2-sec">
        <div className="bk2-sec-head">
          <i>{step}</i>
          <div>
            <h3>{title}</h3>
            {hint ? <small>{hint}</small> : null}
          </div>
          {extra}
        </div>
        {children}
      </section>
    );
  };
  const unitPrice = (type: BookingDeliverable["type"]) =>
    barterOnly ? "Barter" : formatInr(Math.round(creator.priceValue * priceMultiplier([{ type, qty: 1 }], creator)));

  return createPortal(
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet booking-sheet ob-sheet bk2" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header className="bk2-head">
          {editingDraft && (
            <button type="button" className="bk2-back" onClick={() => setEditing(false)} aria-label="Back">
              <Icon name="back" size={16} />
            </button>
          )}
          <div>
            <span>{bookingType === "instant" ? "INSTANT BOOKING" : "SCHEDULED BOOKING"}</span>
            <h2>{editingDraft ? "Edit request" : draft ? "Check your request" : "Build your booking"}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>

        <div className="bk2-creator">
          <img src={creator.image} alt="" />
          <div>
            <strong>{creator.name}</strong>
            <small>{creator.handle}</small>
            <p>
              <span className="bk2-pill star">
                <Icon name="star" fill size={11} /> 4.9
              </span>
              {creatorKm != null && !remote ? <span className="bk2-pill">{formatDistance(creatorKm)} away</span> : null}
              <span className={`bk2-pill ${bookingType === "instant" ? "live" : ""}`}>
                {bookingType === "instant" ? "Available now" : creator.niche || "Creator"}
              </span>
            </p>
          </div>
        </div>

        {!editing ? (
          <section className="bk2-sec bk2-review">
            <div className="bk2-sec-head">
              <i>
                <Icon name="check" size={12} />
              </i>
              <div>
                <h3>Your request</h3>
                <small>{firstName} sees this first</small>
              </div>
              <button type="button" className="bk2-edit" onClick={() => setEditing(true)}>
                Edit
              </button>
            </div>
            <dl className="bk2-review-list">
              <div>
                <dt>What</dt>
                <dd>{deliverableTitle}</dd>
              </div>
              {social && (
                <div>
                  <dt>Posted on</dt>
                  <dd>{CONTENT_PLANS.find((p) => p.id === contentPlan)?.title}</dd>
                </div>
              )}
              <div>
                <dt>When</dt>
                <dd>
                  {bookingType === "instant" ? "Today" : formatIstLabel(new Date(`${dateIso}T00:00:00+05:30`))} · {time ? timeLabel(time) : "As soon as possible"} ·{" "}
                  {DURATION_CHOICES.find((c) => c.mins === duration)?.label || `${Math.round((duration / 60) * 10) / 10} hrs`}
                </dd>
              </div>
              <div>
                <dt>Where</dt>
                <dd>
                  {remote ? (
                    "Remote · they shoot it alone"
                  ) : (
                    <button type="button" className="bk2-review-spot" onClick={() => setSpotOpen(true)}>
                      {spot ? spot.street || spot.label : "Set the shoot spot"}
                      {creatorKm != null ? <small> · {formatDistance(creatorKm)} away</small> : null}
                    </button>
                  )}
                </dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>
                  {paymentTypeLabel(paymentType)}
                  {offerOn && !barterOnly ? ` · your offer ${formatInr(offerAmount)}` : ""}
                  {paymentType !== "paid" && barter.trim() ? ` · ${barter.trim()}` : ""}
                </dd>
              </div>
              {brief.trim() && (
                <div>
                  <dt>Notes</dt>
                  <dd className="bk2-review-notes">{brief.trim()}</dd>
                </div>
              )}
              {references.length > 0 && (
                <div>
                  <dt>References</dt>
                  <dd>{references.length} attached</dd>
                </div>
              )}
            </dl>
            {offerError ? <p className="booking-error">{offerError} — tap Edit to change it</p> : null}
          </section>
        ) : (
          <>
        {section(
          `What should ${firstName} make?`,
          "Pick one or more",
          <DeliverablePicker value={deliverables} onChange={setDeliverables} priceOf={unitPrice} />,
        )}

        {social &&
          section(
            "Where will it be posted?",
            planNote,
            <div className="bk2-plans" role="radiogroup" aria-label="Where the content is posted">
              {CONTENT_PLANS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={contentPlan === p.id}
                  className={`bk2-plan ${contentPlan === p.id ? "on" : ""}`}
                  onClick={() => setContentPlan(p.id)}
                >
                  <span className="bk2-plan-icon">
                    <Icon name={p.icon} size={16} />
                  </span>
                  <strong>{p.title}</strong>
                  <small>{p.note}</small>
                </button>
              ))}
            </div>,
          )}

        {section(
          "When, and for how long?",
          `${firstName} sees this before accepting`,
          <>
            {bookingType !== "instant" && (
              <div className="bk2-field">
                <span>DATE</span>
                <div className="bk2-chips" role="radiogroup" aria-label="Date">
                  {dateOptions.map((c) => (
                    <button key={c.iso} type="button" role="radio" aria-checked={dateIso === c.iso} className={dateIso === c.iso ? "on" : ""} onClick={() => setDateIso(c.iso)}>
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="bk2-field">
              <span>{bookingType === "instant" ? "ARRIVAL TIME · TODAY" : "SHOOT TIME"}</span>
              <div className="bk2-chips" role="radiogroup" aria-label="Shoot time">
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
                <label className={`bk2-time-custom ${time && !TIME_CHOICES.includes(time) ? "on" : ""}`}>
                  <span>Other</span>
                  <input type="time" aria-label="Pick another time" value={TIME_CHOICES.includes(time) ? "" : time} onChange={(e) => setTime(e.target.value)} />
                </label>
              </div>
            </div>
            <div className="bk2-field">
              <span>SHOOT LENGTH</span>
              <DurationPicker value={duration} onChange={setDuration} />
            </div>
            <div className="bk2-field">
              <span>FORMAT</span>
              <div className="bk2-seg" role="radiogroup" aria-label="Format">
                <button type="button" role="radio" aria-checked={!remote} className={!remote ? "on" : ""} onClick={() => setRemote(false)}>
                  <Icon name="pin" size={14} /> On-site
                  <small>{firstName} comes to you</small>
                </button>
                <button type="button" role="radio" aria-checked={remote} className={remote ? "on" : ""} onClick={() => setRemote(true)}>
                  <Icon name="briefcase" size={14} /> Remote
                  <small>{firstName} shoots it alone</small>
                </button>
              </div>
            </div>
          </>,
        )}

        {!remote &&
          section(
            "Where's the shoot?",
            "Check-in works within 150 m of this pin",
            <button type="button" className="bk2-spot" onClick={() => setSpotOpen(true)}>
              <span className="bk2-spot-icon">
                <Icon name="pin" size={16} />
              </span>
              <p>
                <strong>{spot ? spot.street || spot.label : "Set the exact shoot spot"}</strong>
                <small>
                  {spot
                    ? creatorKm != null
                      ? `${formatDistance(creatorKm)} from ${firstName}`
                      : `${spot.lat.toFixed(5)}, ${spot.lon.toFixed(5)}`
                    : `${firstName} checks in against this pin on the day`}
                </small>
              </p>
              {spot ? <AccuracyChip location={spot} /> : <em>Set</em>}
            </button>,
          )}

        {section(
          "What should they know?",
          "Look, script, product, dos and don'ts",
          <>
            <textarea
              className="bk2-textarea"
              rows={3}
              maxLength={1000}
              placeholder={`e.g. Show the product in the first 3 seconds, keep it under 30 sec, bright natural light…`}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
            />
            <div className="bk2-chips small">
              {REQUIREMENT_CHIPS.map((chip) => {
                const on = brief.toLowerCase().includes(chip.toLowerCase());
                return (
                  <button key={chip} type="button" className={on ? "on" : ""} onClick={() => addChip(chip)}>
                    {on ? <Icon name="check" size={11} /> : "+"} {chip}
                  </button>
                );
              })}
            </div>
            <div className="bk2-field fc-gap">
              <span>REFERENCES</span>
              <ReferencesField value={references} onChange={setReferences} />
            </div>
          </>,
        )}

        {section(
          "Payment",
          barterOnly ? `${firstName} is paid in kind — no money changes hands for the work` : null,
          <>
            <PaymentTypePicker value={paymentType} onChange={setPaymentType} barter={barter} onBarter={setBarter} />
            {!barterOnly && (
              <section className={`ob-offer fc-gap ${offerOn ? "on" : ""}`}>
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
                    <small>{offerOn ? `${firstName} can accept or counter` : `Or book at the listed ${formatInr(listPrice)}`}</small>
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
                      {offerError ? `${offerError} — half the listed price` : `Listed at ${formatInr(listPrice)} · minimum ${formatInr(minOffer)}`}
                    </p>
                  </div>
                )}
              </section>
            )}
          </>,
        )}
          </>
        )}

        {similar.length > 0 && (editing || (draft?.count ?? 1) > 1) && (
          <div className="ob-group">
            <div className="ob-group-head">
              <span>
                <strong>Send to more creators</strong>
                <small>Same request to all of them. The first to accept gets the booking — the rest close automatically.</small>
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
                    <small>{barterOnly ? "Barter" : formatInr(Math.round(c.priceValue * priceMultiplier(deliverables, c)))}</small>
                    <i>{on ? <Icon name="check" size={10} /> : "+"}</i>
                  </button>
                );
              })}
            </div>
            {extraIds.length > 0 && !barterOnly && (
              <p className="ob-small">
                {offerOn ? `Your ${formatInr(offerAmount)} offer goes to everyone.` : "Each creator is booked at their own listed price."} You pay for
                whoever accepts.
              </p>
            )}
          </div>
        )}

        <div className="bk2-pay">
          <div className="bk2-pay-head">
            <span>{barterOnly ? "No payment for the work" : `You pay in ${remote ? "2" : "3"} parts`}</span>
            <b>{formatInr(total)}</b>
          </div>
          {!barterOnly && (
            <ol className="bk2-parts">
              <li className="now">
                <i>1</i>
                <span>
                  Now · 20% token<small>Refunded if declined</small>
                </span>
                <b>{formatInr(token)}</b>
              </li>
              {remote ? (
                <li>
                  <i>2</i>
                  <span>After you approve the content</span>
                  <b>{formatInr(total - token)}</b>
                </li>
              ) : (
                <>
                  <li>
                    <i>2</i>
                    <span>When the shoot ends · 40%</span>
                    <b>{formatInr(shootPart)}</b>
                  </li>
                  <li>
                    <i>3</i>
                    <span>After you approve the content · 40%</span>
                    <b>{formatInr(total - token - shootPart)}</b>
                  </li>
                </>
              )}
            </ol>
          )}
          <p className="bk2-fee">
            {barterOnly
              ? `You give: ${barter.trim() || "your barter offer"}`
              : `Creator fee ${formatInr(fee)}${offerOn ? " (your offer)" : ""} + platform fee ${formatInr(total - fee)} (${Math.round(feeRate * 100)}%${
                  fresh && fresh.completedTogether > 0 ? " · repeat discount" : ""
                }, incl. ${formatInr(gst)} GST)${paymentType === "paid_barter" ? ` + barter: ${barter.trim()}` : ""}`}
          </p>
        </div>
        {error ? <p className="booking-error">{error}</p> : null}

        <div className="bk2-bar">
          <div className="bk2-bar-sum">
            <small>Pay now</small>
            <strong>{formatInr(token)}</strong>
          </div>
          <button
            type="button"
            className="bk2-cta"
            disabled={submitting || Boolean(blocker)}
            onClick={() => (token ? setPaying(true) : void submit())}
          >
            {submitting ? "Sending…" : blocker || (token ? "Reserve" : "Send request")} {!submitting && !blocker && <Icon name="arrow" size={16} />}
          </button>
        </div>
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
              ? `Rest ${formatInr(total - token)} after you approve`
              : `${formatInr(shootPart)} after the shoot · ${formatInr(total - token - shootPart)} after you approve`
          }
          onCancel={() => setPaying(false)}
          onPaid={(m) => void submit(m)}
        />
      )}
    </div>,
    document.body,
  );
}
