import { useEffect, useState, type ReactNode } from "react";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { Booking, BookingTerms, Party } from "../../types";
import { DeliverablePicker } from "./BriefFields";
import { deliverableSummary, hasSocialDeliverable, paymentTypeLabel } from "./deliverables";
import { DemoCheckout } from "./DemoCheckout";
import "./bookings.css";

type Role = "brand" | "creator";

const PUBLISH: { id: BookingTerms["publishOn"]; label: string }[] = [
  { id: "creator", label: "Creator" },
  { id: "brand", label: "Brand" },
  { id: "both", label: "Both" },
  { id: "none", label: "None" },
];
const USAGE: { id: BookingTerms["usageRights"]; label: string; hint: string }[] = [
  { id: "none", label: "No reuse", hint: "Only the agreed post" },
  { id: "organic", label: "Organic", hint: "Brand's own pages" },
  { id: "ads", label: "Paid ads", hint: "Organic + ads" },
  { id: "full", label: "Full rights", hint: "Any use" },
];
const MONTHS = [1, 3, 6, 12, 24];
const TRAVEL: { id: BookingTerms["travel"]; label: string }[] = [
  { id: "none", label: "No travel" },
  { id: "creator", label: "Creator covers" },
  { id: "brand", label: "Brand pays" },
];
const JOBS: { key: "script" | "shooting" | "editing" | "equipment"; label: string }[] = [
  { key: "script", label: "Script" },
  { key: "shooting", label: "Shooting" },
  { key: "editing", label: "Editing" },
  { key: "equipment", label: "Equipment" },
];
const CANCEL_POLICY = [
  "Creator declines or doesn't reply: nothing is charged.",
  "Brand cancels 24h+ before the shoot: full token refund.",
  "Brand cancels within 24h: half the token goes to the creator.",
  "Creator cancels: full refund to the brand.",
];

const dateText = (iso?: string) =>
  iso ? new Date(`${iso}T00:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }) : "Not set";
const who = (p: Party, brand: string, creator: string) => (p === "brand" ? brand : creator);

function useCountdown(iso?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [iso]);
  if (!iso) return "";
  const left = Date.parse(iso) - now;
  if (left <= 0) return "Time's up";
  const h = Math.floor(left / 3_600_000);
  const m = Math.max(1, Math.round((left % 3_600_000) / 60_000));
  return h ? `${h} h ${m} min left` : `${m} min left`;
}

/**
 * After the creator accepts: the brand sends the final details, the creator agrees (or asks for
 * changes), then the brand pays the token. Only then does the shoot unlock.
 */
export function ConfirmTerms({ booking: b, role, onBooking }: { booking: Booking; role: Role; onBooking: (b: Booking) => void }) {
  const c = b.confirm!;
  const brand = b.brandName || "The brand";
  const creator = (b.creatorName || "The creator").split(" ")[0];
  const peer = role === "brand" ? creator : brand;
  const left = useCountdown(c.deadlineAt);
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const m = b.money;

  const run = async (fn: () => Promise<{ booking: Booking }>) => {
    setBusy(true);
    setError("");
    try {
      const { booking } = await fn();
      onBooking(booking);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const steps = (
    <ol className="cf-steps" aria-label="Confirm the booking">
      <li className={c.sentAt ? "done" : "now"}>Details sent</li>
      <li className={c.creatorAgreedAt ? "done" : c.sentAt ? "now" : ""}>{role === "brand" ? `${creator} agrees` : "You agree"}</li>
      <li className={c.creatorAgreedAt ? "now" : ""}>Token paid</li>
    </ol>
  );

  const head = (title: string, sub: string) => (
    <header className="cf-head">
      <span className="cf-badge">
        <Icon name="shield" size={15} />
      </span>
      <div>
        <small>CONFIRM THE BOOKING{left ? ` · ${left.toUpperCase()}` : ""}</small>
        <strong>{title}</strong>
        <p>{sub}</p>
      </div>
    </header>
  );

  // ── brand ──
  if (role === "brand") {
    const needsForm = editing || !c.sentAt || Boolean(c.changesNote);
    if (needsForm)
      return (
        <section className="cf">
          {head(c.sentAt ? "Update the details" : `${creator} accepted · confirm the details`, `${creator} agrees to these, then you pay the token.`)}
          {steps}
          {c.changesNote && (
            <p className="cf-changes">
              <Icon name="message" size={13} /> <b>{creator}:</b> {c.changesNote}
            </p>
          )}
          <TermsForm
            booking={b}
            busy={busy}
            onCancel={c.sentAt && !c.changesNote ? () => setEditing(false) : undefined}
            onSend={async (terms) => {
              if (await run(() => api.sendBookingTerms(b.id, terms))) setEditing(false);
            }}
          />
          {error && <p className="bf-error">{error}</p>}
        </section>
      );
    const agreed = Boolean(c.creatorAgreedAt);
    return (
      <section className="cf">
        {head(agreed ? `${creator} agreed · pay to confirm` : `Waiting for ${creator} to agree`, agreed ? "The booking is confirmed once the token is paid." : "You'll get a notification when they agree.")}
        {steps}
        <TermsSummary booking={b} role="brand" />
        {error && <p className="bf-error">{error}</p>}
        <div className="cf-actions">
          <button type="button" className="cf-secondary" disabled={busy} onClick={() => setEditing(true)}>
            Edit details
          </button>
          {agreed && (
            <button
              type="button"
              className="cf-primary"
              disabled={busy}
              onClick={() => ((m?.token ?? 0) > 0 ? setPaying(true) : void run(() => api.payBooking(b.id)))}
            >
              {(m?.token ?? 0) > 0 ? `Pay ${formatInr(m?.token ?? 0)} token` : "Confirm booking"}
            </button>
          )}
        </div>
        {paying && (
          <DemoCheckout
            amount={m?.token ?? 0}
            title="Confirm with a 20% token"
            subtitle={`Held in escrow by Orbitly. The rest is paid as the work happens.`}
            onCancel={() => setPaying(false)}
            onPaid={async (method) => {
              await run(() => api.payBooking(b.id, method));
              setPaying(false);
            }}
          />
        )}
      </section>
    );
  }

  // ── creator ──
  if (!c.sentAt || !c.terms)
    return (
      <section className="cf">
        {head(`Waiting for ${brand}`, `They're sending the final details — you'll check them here before anything is booked.`)}
        {steps}
      </section>
    );
  if (c.creatorAgreedAt)
    return (
      <section className="cf">
        {head("You agreed · waiting for payment", `The booking is confirmed once ${brand} pays the token.`)}
        {steps}
        <TermsSummary booking={b} role="creator" />
      </section>
    );
  return (
    <section className="cf">
      {head(c.changesNote ? "Changes requested" : "Check the final details", c.changesNote ? `${brand} will update the details.` : `Agree to confirm, or ask ${brand} to change something.`)}
      {steps}
      <TermsSummary booking={b} role="creator" />
      {error && <p className="bf-error">{error}</p>}
      {c.changesNote ? (
        <p className="cf-changes">
          <Icon name="message" size={13} /> <b>You asked:</b> {c.changesNote}
        </p>
      ) : askOpen ? (
        <div className="cf-ask">
          <textarea className="bk2-textarea" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change? e.g. 2 revisions, or brand pays travel" />
          <div className="cf-actions">
            <button type="button" className="cf-secondary" disabled={busy} onClick={() => setAskOpen(false)}>
              Back
            </button>
            <button
              type="button"
              className="cf-primary"
              disabled={busy || note.trim().length < 2}
              onClick={async () => {
                if (await run(() => api.askBookingTermChanges(b.id, note.trim()))) setAskOpen(false);
              }}
            >
              Send request
            </button>
          </div>
        </div>
      ) : (
        <div className="cf-actions">
          <button type="button" className="cf-secondary" disabled={busy} onClick={() => setAskOpen(true)}>
            Ask for changes
          </button>
          <button type="button" className="cf-primary" disabled={busy} onClick={() => void run(() => api.agreeBookingTerms(b.id, c.version))}>
            {busy ? "Agreeing…" : "Agree to details"}
          </button>
        </div>
      )}
    </section>
  );
}

/** Read-only view of the terms, for both sides. */
export function TermsSummary({ booking: b, role }: { booking: Booking; role: Role }) {
  const t = b.confirm?.terms;
  if (!t) return null;
  const brand = b.brandName || "Brand";
  const creator = (b.creatorName || "Creator").split(" ")[0];
  const m = b.money;
  const social = hasSocialDeliverable(t.deliverables);
  const rows: [string, ReactNode][] = [
    ["Deliverables", deliverableSummary(t.deliverables)],
    ...(social ? ([["Posted on", t.publishOn === "both" ? `Both accounts (collab)` : t.publishOn === "none" ? "Not posted" : `${t.publishOn === "brand" ? brand : creator}'s account`]] as [string, ReactNode][]) : []),
    ...JOBS.map(({ key, label }) => [label, who(t[key], brand, creator)] as [string, ReactNode]),
    ["Raw footage", t.rawFootage ? "Included" : "Not included"],
    ["Revisions", t.revisions ? `${t.revisions} included` : "None"],
    ["Delivery by", dateText(t.deliveryDate)],
    ...(social && t.publishOn !== "none" ? ([["Published by", dateText(t.publishDate)]] as [string, ReactNode][]) : []),
    ["Approval", t.approvalRequired ? `${brand} approves before posting` : "Not needed"],
    ["Usage rights", t.usageRights === "none" ? "No reuse" : `${USAGE.find((u) => u.id === t.usageRights)?.label} · ${t.usageMonths} month${t.usageMonths === 1 ? "" : "s"}`],
    ["Travel", t.travel === "none" ? "No travel" : t.travel === "brand" ? `${brand} pays${t.travelAmount ? ` ${formatInr(t.travelAmount)}` : ""}` : `${creator} covers it`],
    ...(b.paymentType && b.paymentType !== "paid" ? ([["Barter", t.barterDetails || b.barterDetails || paymentTypeLabel(b.paymentType)]] as [string, ReactNode][]) : []),
    [
      "Final price",
      role === "brand"
        ? `${formatInr(m?.total ?? 0)} total · creator fee ${formatInr(b.creatorFee ?? 0)}`
        : `${formatInr(b.creatorFee ?? 0)} · you get ${formatInr(m?.payout ?? 0)} after ${Math.round((b.commissionRate ?? 0) * 100)}% commission`,
    ],
    ...(role === "brand" && (m?.total ?? 0) > 0 ? ([["Taxes", `Platform fee ${formatInr(m?.brandFee ?? 0)} incl. ${formatInr(m?.gst ?? 0)} GST`]] as [string, ReactNode][]) : []),
  ];
  return (
    <div className="cf-summary">
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {t.notes && <p className="cf-notes">{t.notes}</p>}
      <details className="cf-policy">
        <summary>Cancellation & refunds</summary>
        <ul>
          {CANCEL_POLICY.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function TermsForm({
  booking: b,
  busy,
  onSend,
  onCancel,
}: {
  booking: Booking;
  busy: boolean;
  onSend: (t: BookingTerms) => void;
  onCancel?: () => void;
}) {
  const [t, setT] = useState<BookingTerms | null>(b.confirm?.terms || null);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    if (t) return;
    api
      .bookingTermsDraft(b.id)
      .then(({ terms }) => setT(terms))
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Couldn't load the details"));
  }, [b.id, t]);
  if (!t) return <p className="ob-small center">{loadError || "Loading the details…"}</p>;
  const set = <K extends keyof BookingTerms>(k: K, v: BookingTerms[K]) => setT((prev) => (prev ? { ...prev, [k]: v } : prev));
  const brand = b.brandName || "Brand";
  const creator = (b.creatorName || "Creator").split(" ")[0];
  const social = hasSocialDeliverable(t.deliverables);
  const barter = b.paymentType && b.paymentType !== "paid";
  const chips = <T extends string | number>(items: { id: T; label: string }[], value: T, onPick: (v: T) => void) => (
    <div className="bk2-chips">
      {items.map((i) => (
        <button type="button" key={String(i.id)} className={value === i.id ? "on" : ""} onClick={() => onPick(i.id)}>
          {i.label}
        </button>
      ))}
    </div>
  );
  const field = (label: string, body: ReactNode) => (
    <div className="bk2-field">
      <span>{label}</span>
      {body}
    </div>
  );

  return (
    <div className="cf-form">
      {field("FINAL DELIVERABLES", <DeliverablePicker value={t.deliverables} onChange={(v) => set("deliverables", v)} />)}
      {social && field("PUBLISHING ACCOUNT", chips(PUBLISH, t.publishOn, (v) => set("publishOn", v)))}
      {field(
        "WHO HANDLES WHAT",
        <div className="cf-jobs">
          {JOBS.map(({ key, label }) => (
            <div key={key} className="cf-job">
              <b>{label}</b>
              <div className="cf-toggle">
                {(["brand", "creator"] as Party[]).map((p) => (
                  <button type="button" key={p} className={t[key] === p ? "on" : ""} onClick={() => set(key, p)}>
                    {p === "brand" ? brand.split(" ")[0] : creator}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>,
      )}
      <div className="cf-row2">
        {field(
          "RAW FOOTAGE",
          chips(
            [
              { id: "yes", label: "Included" },
              { id: "no", label: "No" },
            ],
            t.rawFootage ? "yes" : "no",
            (v) => set("rawFootage", v === "yes"),
          ),
        )}
        {field(
          "REVISIONS",
          <div className="bf-qty cf-qty">
            <button type="button" aria-label="Fewer revisions" onClick={() => set("revisions", Math.max(0, t.revisions - 1))}>
              −
            </button>
            <b>{t.revisions}</b>
            <button type="button" aria-label="More revisions" onClick={() => set("revisions", Math.min(5, t.revisions + 1))}>
              +
            </button>
          </div>,
        )}
      </div>
      <div className="bf-row cf-dates">
        <label className="bf-input">
          <span>Delivery deadline</span>
          <input type="date" value={t.deliveryDate || ""} onChange={(e) => set("deliveryDate", e.target.value || undefined)} />
        </label>
        {social && t.publishOn !== "none" && (
          <label className="bf-input">
            <span>Publishing deadline</span>
            <input type="date" value={t.publishDate || ""} onChange={(e) => set("publishDate", e.target.value || undefined)} />
          </label>
        )}
      </div>
      {field(
        "APPROVAL BEFORE POSTING",
        chips(
          [
            { id: "yes", label: "Required" },
            { id: "no", label: "Not needed" },
          ],
          t.approvalRequired ? "yes" : "no",
          (v) => set("approvalRequired", v === "yes"),
        ),
      )}
      {field("USAGE RIGHTS", chips(USAGE, t.usageRights, (v) => set("usageRights", v)))}
      {t.usageRights !== "none" &&
        field(
          "FOR HOW LONG",
          chips(
            MONTHS.map((n) => ({ id: n, label: `${n} mo` })),
            t.usageMonths,
            (v) => set("usageMonths", v),
          ),
        )}
      {field("TRAVEL", chips(TRAVEL, t.travel, (v) => set("travel", v)))}
      {t.travel === "brand" && (
        <label className="bf-input bf-money">
          <span>Travel amount (INR)</span>
          <input inputMode="numeric" value={t.travelAmount ? t.travelAmount.toLocaleString("en-IN") : ""} onChange={(e) => set("travelAmount", Number(e.target.value.replace(/\D/g, "")) || undefined)} placeholder="500" />
        </label>
      )}
      {barter && (
        <label className="bf-input">
          <span>Barter</span>
          <input maxLength={200} value={t.barterDetails || ""} onChange={(e) => set("barterDetails", e.target.value)} />
        </label>
      )}
      <label className="bf-input">
        <span>Anything else (optional)</span>
        <input maxLength={300} value={t.notes || ""} onChange={(e) => set("notes", e.target.value || undefined)} placeholder="e.g. Tag @ourbrand in the caption" />
      </label>
      <p className="cf-price">
        Final price <b>{formatInr(b.money?.total ?? 0)}</b> · creator fee {formatInr(b.creatorFee ?? 0)}. To change the price, send an offer in chat.
      </p>
      <div className="cf-actions">
        {onCancel && (
          <button type="button" className="cf-secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" className="cf-primary" disabled={busy || !t.deliverables.length} onClick={() => onSend(t)}>
          {busy ? "Sending…" : `Send to ${creator}`}
        </button>
      </div>
    </div>
  );
}
