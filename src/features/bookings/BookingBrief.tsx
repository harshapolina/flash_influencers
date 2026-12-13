import { Icon, type IconName } from "../../lib/icons";
import type { Booking, ContentPlan } from "../../types";
import { deliverableLabel, hasSocialDeliverable, paymentTypeLabel } from "./deliverables";
import { ReferenceList } from "./BriefFields";

/** "1 hr", "1 hr 30 min", "Half day · 4 hrs" */
export function durationLabel(mins?: number) {
  if (!mins) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (mins === 240) return "Half day · 4 hrs";
  if (mins === 480) return "Full day · 8 hrs";
  if (!h) return `${m} min`;
  return `${h} hr${h > 1 ? "s" : ""}${m ? ` ${m} min` : ""}`;
}

/** Where the finished content goes, from the creator's side. */
const PLAN_FOR_CREATOR: Record<ContentPlan, { title: string; note: (brand: string) => string }> = {
  creator: { title: "On your page", note: (brand) => `Posted as a collab with ${brand}` },
  brand: { title: `For the brand's page`, note: (brand) => `You send ${brand} the edited video` },
  raw: { title: "Raw footage", note: (brand) => `${brand} edits it themselves` },
};

const isRemote = (b: Booking) => /^remote/i.test(b.location || "");

function whenText(b: Booking) {
  const instant = b.bookingType === "instant" || b.mode === "instant";
  const time = b.time
    ? new Date(`2000-01-01T${b.time}:00`).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : instant
      ? "As soon as possible"
      : "";
  return [instant ? "Today" : b.date, time].filter(Boolean).join(" · ");
}

/**
 * Everything the brand asked for, laid out so the creator can decide before accepting:
 * what to make, where it goes, how long the shoot is, when, where, and the brand's notes.
 */
export function BookingBrief({
  booking: b,
  compact = false,
  chips = false,
}: {
  booking: Booking;
  compact?: boolean;
  /** One glanceable row of pills (request pop-up): only what's set, no labels. */
  chips?: boolean;
}) {
  const brand = b.brandName || "The brand";
  const plan = PLAN_FOR_CREATOR[b.contentPlan || "creator"];
  const length = durationLabel(b.durationMins);
  const social = !b.deliverables?.length || hasSocialDeliverable(b.deliverables);
  const pay = b.paymentType && b.paymentType !== "paid" ? paymentTypeLabel(b.paymentType) : "";
  const tiles: { icon: IconName; label: string; value: string; note?: string; wide?: boolean }[] = [
    { icon: "camera", label: "Deliverable", value: b.deliverable || "Content", note: b.revisionsIncluded ? `${b.revisionsIncluded} revision included` : "1 revision included" },
    social
      ? { icon: "instagram", label: "Where it's posted", value: plan.title, note: plan.note(brand) }
      : { icon: "briefcase", label: "Where it goes", value: "To the brand", note: `You hand the content to ${brand}` },
    { icon: "clock", label: "Shoot length", value: length || "Not set", note: length ? `${brand} needs you for this long` : "Ask in chat if it matters" },
    { icon: "calendar", label: "When", value: whenText(b) || "To be confirmed" },
    {
      icon: isRemote(b) ? "briefcase" : "pin",
      label: "Format",
      value: isRemote(b) ? "Remote" : "On-site",
      note: isRemote(b) ? "Shoot on your own and send the content" : "You go to the brand's spot",
    },
  ];
  if (pay) tiles.push({ icon: "wallet", label: "Payment", value: pay, note: b.barterDetails || undefined, wide: true });
  const lines = (b.brief || "")
    .split(/\n+/)
    .map((l) => l.replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean);

  if (chips) {
    const pills = tiles.filter((t) => t.value && t.value !== "Not set" && t.value !== "To be confirmed");
    return (
      <section className="bbrief bbrief-chips" aria-label="What the brand needs">
        <ul>
          {pills.map((t) => (
            <li key={t.label} aria-label={`${t.label}: ${t.value}`}>
              <Icon name={t.icon} size={13} />
              {t.value}
            </li>
          ))}
        </ul>
        {lines.length > 0 && (
          <p className="bbrief-chips-note">
            <Icon name="sparkles" size={12} /> {lines.slice(0, 2).join(" · ")}
            {lines.length > 2 ? ` +${lines.length - 2} more` : ""}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className={`bbrief${compact ? " compact" : ""}`} aria-label="What the brand needs">
      {b.deliverables && b.deliverables.length > 1 && (
        <ul className="bbrief-items" aria-label="Deliverables">
          {b.deliverables.map((d) => (
            <li key={d.type}>
              <b>{d.qty}×</b> {deliverableLabel(d.type)}
            </li>
          ))}
        </ul>
      )}
      <div className="bbrief-grid">
        {tiles.map((t) => (
          <div key={t.label} className={`bbrief-tile${t.wide ? " wide" : ""}`}>
            <span className="bbrief-icon" aria-hidden>
              <Icon name={t.icon} size={14} />
            </span>
            <small>{t.label}</small>
            <strong>{t.value}</strong>
            {t.note && !compact ? <em>{t.note}</em> : null}
          </div>
        ))}
      </div>
      {(lines.length > 0 || b.references?.length || !compact) && (
      <div className="bbrief-req">
        <small>
          <Icon name="sparkles" size={12} /> {brand.toUpperCase()}'S REQUIREMENTS
        </small>
        {lines.length ? (
          <ul>
            {lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        ) : (
          <p>No special requirements — ask in chat if you need anything.</p>
        )}
        {b.references?.length ? <ReferenceList refs={b.references} from={brand} /> : null}
      </div>
      )}
    </section>
  );
}
