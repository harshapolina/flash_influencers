import { useState } from "react";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { Booking } from "../../types";

export function ReviewSheet({
  booking,
  onDone,
  onClose,
}: {
  booking: Booking;
  onDone: () => void;
  onClose: () => void;
}) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await api.createReview({ bookingId: booking.id, rating, comment: comment.trim() || undefined });
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit review");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-layer" role="dialog" aria-modal="true">
      <div className="bottom-sheet booking-sheet">
        <div className="sheet-handle" />
        <header>
          <div>
            <span>RATE COLLABORATION</span>
            <h2>{booking.creatorName || "Creator"}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </header>
        {error ? <p className="booking-error">{error}</p> : null}
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              className={rating === value ? "active" : ""}
              onClick={() => setRating(value)}
              aria-label={`${value} stars`}
            >
              {value}★
            </button>
          ))}
        </div>
        <label>
          Comment
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="How did the collaboration go?"
            rows={3}
          />
        </label>
        <button
          type="button"
          className="apply-button"
          style={{ marginTop: 12, width: "100%" }}
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? "Submitting…" : "Submit review"}
        </button>
      </div>
    </div>
  );
}
