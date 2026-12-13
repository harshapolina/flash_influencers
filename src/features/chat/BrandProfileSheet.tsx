import { createPortal } from "react-dom";
import { motion } from "motion/react";
import type { BrandCard } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { useBackHandler } from "../../lib/backButton";
import "./chatProfile.css";

const since = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
};

/** What a creator sees on tapping a brand in chat: who they are and how they've booked before. */
export function BrandProfileSheet({
  card,
  name,
  image,
  onClose,
  onCall,
}: {
  card: BrandCard;
  name: string;
  image?: string;
  onClose: () => void;
  onCall?: () => void;
}) {
  useBackHandler(onClose);
  const title = card.company || name;
  const sub = [card.industry, card.city].filter(Boolean).join(" · ");
  return createPortal(
    <div className="sheet-layer bp-layer" onClick={onClose}>
      <motion.div
        className="bp-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${title} profile`}
        onClick={(e) => e.stopPropagation()}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", duration: 0.45, bounce: 0.08 }}
      >
        <div className="sheet-handle" />
        <button type="button" className="bp-close" onClick={onClose} aria-label="Close">
          <Icon name="close" size={16} />
        </button>
        <div className="bp-head">
          <div className="bp-logo">{image ? <img src={image} alt="" /> : <span>{title.slice(0, 1).toUpperCase()}</span>}</div>
          <h2>
            {title}
            {card.verified && (
              <span className="bp-verified" aria-label="Verified">
                <Icon name="check" size={11} />
              </span>
            )}
          </h2>
          {title !== name && <p className="bp-person">{name}</p>}
          {sub && <p className="bp-sub">{sub}</p>}
        </div>

        <div className="bp-stats">
          <div>
            <strong>{card.bookingsWithYou}</strong>
            <small>With you</small>
          </div>
          <div>
            <strong>{card.completedTotal}</strong>
            <small>Completed</small>
          </div>
          <div>
            <strong>{since(card.memberSince)}</strong>
            <small>On Orbitly</small>
          </div>
        </div>

        <div className="bp-notes">
          <p>
            <Icon name="shield" size={15} /> Payments held by Orbitly until the work is approved
          </p>
          <p>
            <Icon name="lock" size={15} /> Calls and chat stay in the app · numbers stay private
          </p>
        </div>

        <div className="bp-actions">
          {onCall && (
            <button type="button" className="bp-call" onClick={onCall}>
              <Icon name="phone" size={16} /> Call
            </button>
          )}
          <button type="button" className="bp-msg" onClick={onClose}>
            <Icon name="message" size={16} /> Message
          </button>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
