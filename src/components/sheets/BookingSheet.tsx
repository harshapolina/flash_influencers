import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { PLATFORM_FEE_RATE, formatInr } from "../../data";
import { Icon } from "../../lib/icons";
import { addIstDays, formatIstLabel, startOfIstDay, toIstIsoDate } from "../../lib/istDate";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";
import type { BookingType, Creator } from "../../types";

function scheduledDateChoices() {
  const today = startOfIstDay();
  return [1, 3, 7].map((offset) => {
    const date = addIstDays(today, offset);
    return { iso: toIstIsoDate(date), label: formatIstLabel(date) };
  });
}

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
  onSuccess: (payload: {
    deliverable: string;
    price: number;
    date: string;
    location: string;
    bookingType: BookingType;
    multiplier: number;
  }) => void | Promise<void>;
  onClose: () => void;
}) {
  useOrbitOverlay();
  const dateChoices = useMemo(() => scheduledDateChoices(), []);
  const todayIso = useMemo(() => toIstIsoDate(), []);
  const [deliverable, setDeliverable] = useState<"reel" | "bundle">("reel");
  const [dateIso, setDateIso] = useState(
    bookingType === "instant" ? todayIso : dateChoices[0]?.iso || todayIso,
  );
  const [location, setLocation] = useState(creator.city || "Mumbai");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const multiplier = deliverable === "bundle" ? 1.5 : 1;
  const subtotal = Math.round(creator.priceValue * multiplier);
  const fee = Math.round(subtotal * PLATFORM_FEE_RATE);
  const total = subtotal + fee;
  const deliverableTitle = deliverable === "reel" ? "Instagram Reel" : "Reel + 3 Stories";
  const dateLabel =
    bookingType === "instant"
      ? "Today"
      : dateChoices.find((choice) => choice.iso === dateIso)?.label || formatIstLabel(startOfIstDay());

  if (successId) {
    return createPortal(
      <div className="sheet-layer">
        <div className="bottom-sheet booking-success">
          <div className="success-check">
            <Icon name="check" size={30} />
          </div>
          <h2>Request sent</h2>
          <p>
            {creator.name.split(" ")[0]} has 24 hours to respond. We’ll notify you when the status
            changes.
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
      <div className="bottom-sheet booking-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span>BOOK CREATOR · 1 OF 3</span>
            <h2>Build your booking</h2>
          </div>
          <button type="button" onClick={onClose}>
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
          <button
            type="button"
            onClick={() => setLocation((current) => (current === creator.city ? "Remote" : creator.city || "Mumbai"))}
          >
            <span>LOCATION</span>
            <strong>
              <Icon name="pin" size={15} />
              {location}
            </strong>
          </button>
        </div>
        <div className="booking-total">
          <span>
            Estimated total <small>Includes {formatInr(fee)} platform fee</small>
          </span>
          <strong>{formatInr(total)}</strong>
        </div>
        {error ? <p className="booking-error">{error}</p> : null}
        <button
          className="apply-button"
          type="button"
          disabled={submitting}
          onClick={async () => {
            setSubmitting(true);
            setError("");
            try {
              await onSuccess({
                deliverable: deliverableTitle,
                price: total,
                date: bookingType === "instant" ? todayIso : dateIso,
                location,
                bookingType,
                multiplier,
              });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not send booking");
            } finally {
              setSubmitting(false);
            }
          }}
        >
          {submitting ? "Sending…" : "Send booking request"}{" "}
          {!submitting && <Icon name="arrow" size={16} />}
        </button>
        <p className="booking-note">
          <Icon name="shield" size={13} /> No charge until {creator.name.split(" ")[0]} accepts
        </p>
      </div>
    </div>,
    document.body,
  );
}
