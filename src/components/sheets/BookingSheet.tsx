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
import type { BookingQuote, BookingType, Creator } from "../../types";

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
  location: string;
  bookingType: BookingType;
  multiplier: number;
  offerAmount?: number;
  geo?: { lat: number; lon: number };
  paymentMethod?: PayMethod;
};

const FALLBACK_FEE_RATE = 0.08;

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
  const [dateIso, setDateIso] = useState(
    bookingType === "instant" ? todayIso : dateChoices[0]?.iso || todayIso,
  );
  const [remote, setRemote] = useState(false);
  const [spot, setSpot] = useState<AppLocation | null>(state.location);
  const [spotOpen, setSpotOpen] = useState(false);
  const [offerOn, setOfferOn] = useState(false);
  const [offer, setOffer] = useState("");
  const [quote, setQuote] = useState<BookingQuote | null>(null);
  const [paying, setPaying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const firstName = creator.name.split(" ")[0];
  const multiplier = deliverable === "bundle" ? 1.5 : 1;
  const listPrice = Math.round(creator.priceValue * multiplier);
  const offerAmount = offerOn ? Number(offer.replace(/\D/g, "")) || 0 : 0;
  const minOffer = Math.round(listPrice * 0.5);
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

  const submit = async (paymentMethod: PayMethod) => {
    setSubmitting(true);
    setError("");
    try {
      await onSuccess({
        deliverable: deliverableTitle,
        price: total,
        date: bookingType === "instant" ? todayIso : dateIso,
        location: remote
          ? "Remote"
          : [spot?.street, spot?.city].filter(Boolean).join(", ") || creator.city || "On-site",
        bookingType,
        multiplier,
        offerAmount: offerOn ? offerAmount : undefined,
        geo: !remote && spot ? { lat: spot.lat, lon: spot.lon } : undefined,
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
            {firstName} has {bookingType === "instant" ? "15 minutes" : "24 hours"} to respond. Your {formatInr(token)}{" "}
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

        <button
          type="button"
          className={`ob-offer-toggle ${offerOn ? "on" : ""}`}
          onClick={() => setOfferOn((v) => !v)}
          aria-pressed={offerOn}
        >
          <span>
            <Icon name="message" size={14} /> Make an offer instead
          </span>
          <small>{offerOn ? "On" : `${firstName} can accept or counter`}</small>
        </button>
        {offerOn && (
          <>
            <div className="ob-amount" style={{ marginTop: 8 }}>
              <span>₹</span>
              <input
                inputMode="numeric"
                aria-label="Your offer"
                placeholder={String(Math.round(listPrice * 0.9))}
                value={offer}
                onChange={(e) => setOffer(e.target.value.replace(/\D/g, ""))}
                autoFocus
              />
            </div>
            {offerError ? (
              <p className="booking-error">{offerError}</p>
            ) : (
              <p className="ob-small">Listed at {formatInr(listPrice)}</p>
            )}
          </>
        )}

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
          <div className="ob-line">
            <span>Balance after you approve the content</span>
            <b>{formatInr(total - token)}</b>
          </div>
        </div>
        {error ? <p className="booking-error">{error}</p> : null}
        <button
          className="apply-button"
          type="button"
          disabled={submitting || !fee || Boolean(offerError) || (!remote && !spot)}
          onClick={() => setPaying(true)}
        >
          {submitting ? "Sending…" : `Reserve · pay ${formatInr(token)}`}{" "}
          {!submitting && <Icon name="arrow" size={16} />}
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
          subtitle={`Held in escrow. The ${formatInr(total - token)} balance is charged only after you approve the content.`}
          onCancel={() => setPaying(false)}
          onPaid={submit}
        />
      )}
    </div>,
    document.body,
  );
}
