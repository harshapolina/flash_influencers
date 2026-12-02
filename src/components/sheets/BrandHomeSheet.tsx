import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  buildBrandHomeMetrics,
  creators,
  formatCompactCount,
  formatInr,
} from "../../data";
import { Icon } from "../../lib/icons";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";

export type BrandHomeSheetKind =
  | "approvals"
  | "applications"
  | "payment"
  | "reports"
  | "live";

const CHECKLIST = [
  "Brand visible in first 5 seconds",
  "Natural-light direction",
  "Required CTA included",
] as const;

export function BrandHomeSheet({
  kind,
  onClose,
  onPaid,
}: {
  kind: BrandHomeSheetKind;
  onClose: () => void;
  onPaid?: () => void;
}) {
  useOrbitOverlay();
  const [checks, setChecks] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);

  const metrics = useMemo(() => buildBrandHomeMetrics(creators), []);
  const {
    featured,
    applicationsCampaign,
    pendingApprovals,
    applicationsPending,
    applicantCreators,
    audienceReach,
    engagement,
    clicks,
    conversions,
    chartHighlight,
    reachGrowth,
    paymentDue,
    paymentCreator,
  } = metrics;
  const submitter = creators[1] || creators[0];
  const applicant = paymentCreator || creators[0];

  const title = useMemo(() => {
    if (kind === "approvals") return "Approvals";
    if (kind === "applications") return "Applications";
    if (kind === "payment") return "Payment";
    if (kind === "live") return "Live campaign";
    return "Reports";
  }, [kind]);

  const eyebrow = useMemo(() => {
    if (kind === "approvals") return `${pendingApprovals} NEED REVIEW`;
    if (kind === "applications") return `${applicationsPending} NEW`;
    if (kind === "payment") return "MILESTONE PAYMENT";
    if (kind === "live") return "ACTIVE CAMPAIGN";
    return "PERFORMANCE";
  }, [kind, pendingApprovals, applicationsPending]);

  const toggleCheck = (item: string) => {
    setChecks((list) => (list.includes(item) ? list.filter((i) => i !== item) : [...list, item]));
  };

  const finish = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast("");
      onClose();
    }, 900);
  };

  return createPortal(
    <div className="sheet-layer brand-home-sheet-layer" onClick={onClose}>
      <div
        className="bottom-sheet brand-home-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-handle" />
        <header>
          <div>
            <span>{eyebrow}</span>
            <h2>{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="brand-home-sheet-body">
          {kind === "approvals" && (
            <>
              <p className="brand-home-sheet-lead">
                Review against the brief and keep feedback specific.
              </p>
              <div className="bhs-submission-preview">
                <img src={submitter.image} alt="" />
                <span>
                  <Icon name="camera" size={14} /> FINAL REEL · 00:32
                </span>
              </div>
              <div className="bhs-person-row">
                <img src={submitter.image} alt="" />
                <p>
                  <strong>{submitter.name}</strong>
                  <small>
                    {featured.title} · Final reel
                  </small>
                </p>
                <b>V2</b>
              </div>
              <label>CHECKLIST</label>
              <div className="bhs-check-list">
                {CHECKLIST.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={checks.includes(item) ? "active" : ""}
                    onClick={() => toggleCheck(item)}
                  >
                    <i>{checks.includes(item) ? <Icon name="check" size={10} /> : null}</i>
                    {item}
                  </button>
                ))}
              </div>
              <label>FEEDBACK</label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add clear feedback for the creator…"
                rows={3}
              />
              <div className="brand-home-sheet-actions">
                <button type="button" onClick={() => finish("Changes requested")}>
                  Request changes
                </button>
                <button type="button" className="primary" onClick={() => finish("Content approved")}>
                  Approve
                </button>
              </div>
            </>
          )}

          {kind === "applications" && (
            <>
              <p className="brand-home-sheet-lead">
                Meet your strongest fits for {applicationsCampaign.title}.
              </p>
              <div className="bhs-applicant-list">
                {applicantCreators.map((creator) => (
                  <article key={creator.id}>
                    <img src={creator.image} alt={creator.name} />
                    <div>
                      <span>{creator.match}% MATCH</span>
                      <strong>{creator.name}</strong>
                      <small>
                        {creator.niche} · {creator.followers}
                      </small>
                    </div>
                    <aside>
                      <strong>{creator.price}</strong>
                      <button type="button" onClick={() => finish(`${creator.name} accepted`)}>
                        Accept
                      </button>
                    </aside>
                  </article>
                ))}
              </div>
              <div className="brand-home-sheet-actions">
                <button type="button" onClick={onClose}>
                  Close
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => finish(`${applicant.name} accepted`)}
                >
                  Accept top match
                </button>
              </div>
            </>
          )}

          {kind === "payment" && (
            <>
              <p className="brand-home-sheet-lead">
                The approved deliverable has unlocked this payment.
              </p>
              <div className="bhs-payment-card">
                <img src={applicant.image} alt="" />
                <strong>{applicant.name}</strong>
                <small>
                  {featured.title} · Final Reel
                </small>
                <b>{formatInr(paymentDue)}</b>
                <div>
                  <span>Platform fee</span>
                  <em>{formatInr(Math.round(paymentDue * 0.08))}</em>
                </div>
                <div>
                  <span>Total</span>
                  <em>{formatInr(Math.round(paymentDue * 1.08))}</em>
                </div>
              </div>
              <div className="bhs-method-row">
                <span>
                  <Icon name="wallet" size={16} />
                </span>
                <p>
                  <strong>Business card ···· 9024</strong>
                  <small>Visa · {featured.brand}</small>
                </p>
                <Icon name="check" size={14} />
              </div>
              <div className="brand-home-sheet-actions">
                <button type="button" onClick={onClose}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    onPaid?.();
                    finish("Payment complete");
                    setBusy(false);
                  }}
                >
                  {busy ? "Paying…" : "Pay securely"}
                </button>
              </div>
            </>
          )}

          {kind === "reports" && (
            <>
              <p className="brand-home-sheet-lead">Campaign performance across your live work.</p>
              <div className="bhs-kpi-grid">
                {[
                  [formatCompactCount(audienceReach), "Reach", `${Math.round(reachGrowth)}%`],
                  [formatCompactCount(engagement), "Engagement", `${Math.round(reachGrowth)}%`],
                  [formatCompactCount(clicks), "Clicks", "8%"],
                  [conversions.toLocaleString("en-IN"), "Conversions", `${Math.round(reachGrowth)}%`],
                ].map(([value, label, delta]) => (
                  <div key={label}>
                    <strong>{value}</strong>
                    <span>{label}</span>
                    <small>↑ {delta}</small>
                  </div>
                ))}
              </div>
              <div className="bhs-report-card">
                <small>TOP PERFORMER</small>
                <div>
                  <img src={applicant.image} alt="" />
                  <p>
                    <strong>{applicant.name}</strong>
                    <small>
                      {formatCompactCount(chartHighlight)} reach · {applicant.engagement} engagement
                    </small>
                  </p>
                </div>
              </div>
              <div className="brand-home-sheet-actions">
                <button type="button" className="primary" onClick={onClose}>
                  Done
                </button>
              </div>
            </>
          )}

          {kind === "live" && (
            <>
              <div className="bhs-live-card">
                <small>{featured.brand.toUpperCase()}</small>
                <strong>{featured.title}</strong>
                <p>{featured.creatorsConfirmed}</p>
                <div className="bhs-live-meta">
                  <span>Due {featured.due}</span>
                  <span>{featured.deliverables}</span>
                </div>
                <div className="bhs-live-progress">
                  <div>
                    <span>Progress</span>
                    <b>{featured.progress}%</b>
                  </div>
                  <i>
                    <b style={{ width: `${featured.progress}%` }} />
                  </i>
                </div>
              </div>
              {featured.needsAttention ? (
                <p className="brand-home-sheet-lead">{featured.needsAttention}</p>
              ) : null}
              <div className="brand-home-sheet-actions">
                <button type="button" onClick={onClose}>
                  Close
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => finish("Opened campaign workspace")}
                >
                  Manage
                </button>
              </div>
            </>
          )}
        </div>

        {toast ? <div className="brand-home-sheet-toast">{toast}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
