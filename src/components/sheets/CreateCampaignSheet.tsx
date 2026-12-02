import { useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../lib/icons";
import { useOrbitOverlay } from "../../lib/useOrbitOverlay";

const OBJECTIVES = ["Awareness", "Content", "Conversions"] as const;
const DELIVERABLES = ["Instagram Reel", "Stories", "UGC video", "Static post"] as const;
const NICHES = ["Fashion", "Beauty", "Lifestyle", "Food"] as const;
const BUDGETS = ["₹40,000", "₹80,000", "₹1,50,000", "₹3,00,000"] as const;

type Step = 0 | 1 | 2;

export function CreateCampaignSheet({
  onClose,
  onPublish,
}: {
  onClose: () => void;
  onPublish: (payload: { title: string; deliverables: string; pay?: string }) => void | Promise<void>;
}) {
  const [step, setStep] = useState<Step>(0);
  const [name, setName] = useState("");
  const [objective, setObjective] = useState<(typeof OBJECTIVES)[number]>("Awareness");
  const [summary, setSummary] = useState("");
  const [deliverables, setDeliverables] = useState<string[]>(["Instagram Reel"]);
  const [niches, setNiches] = useState<string[]>(["Fashion"]);
  const [budget, setBudget] = useState<(typeof BUDGETS)[number]>("₹80,000");
  const [startDate, setStartDate] = useState("2025-06-24");
  const [endDate, setEndDate] = useState("2025-07-18");
  useOrbitOverlay();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const toggle = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  };

  const canContinue =
    step === 0 ? name.trim().length > 1 : step === 1 ? deliverables.length > 0 : true;

  const publish = async () => {
    setBusy(true);
    setError("");
    try {
      await onPublish({
        title: name.trim() || "Untitled campaign",
        deliverables: deliverables.join(", ") || "Instagram Reel",
        pay: budget,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish campaign");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return createPortal(
      <div className="sheet-layer create-campaign-layer" onClick={onClose}>
        <div
          className="bottom-sheet create-campaign-sheet create-campaign-success"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sheet-handle" />
          <div className="create-campaign-success-mark">
            <Icon name="check" size={28} />
          </div>
          <small>CAMPAIGN LIVE</small>
          <h2>{name.trim() || "Untitled campaign"}</h2>
          <p>
            {deliverables.slice(0, 2).join(" · ") || "Reel"} · {budget} · Recruiting creators now
          </p>
          <button type="button" className="apply-button" onClick={onClose}>
            View campaigns
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="sheet-layer create-campaign-layer" onClick={onClose}>
      <div className="bottom-sheet create-campaign-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span>
              NEW CAMPAIGN · {step + 1} OF 3
            </span>
            <h2>
              {step === 0 ? "Campaign details" : step === 1 ? "Creators & content" : "Budget & publish"}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="create-campaign-progress" aria-hidden>
          <i style={{ width: `${((step + 1) / 3) * 100}%` }} />
        </div>

        <div className="create-campaign-body">
          {step === 0 && (
            <>
              <label htmlFor="campaign-name">CAMPAIGN NAME</label>
              <input
                id="campaign-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Summer Edit 2025"
                autoFocus
              />

              <label>OBJECTIVE</label>
              <div className="option-pills">
                {OBJECTIVES.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={objective === item ? "active" : ""}
                    onClick={() => setObjective(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>

              <label htmlFor="campaign-summary">BRIEF</label>
              <textarea
                id="campaign-summary"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Tell creators what success looks like…"
                rows={3}
              />
            </>
          )}

          {step === 1 && (
            <>
              <label>DELIVERABLES</label>
              <div className="option-pills">
                {DELIVERABLES.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={deliverables.includes(item) ? "active" : ""}
                    onClick={() => toggle(deliverables, item, setDeliverables)}
                  >
                    {item}
                  </button>
                ))}
              </div>

              <label>NICHE</label>
              <div className="option-pills">
                {NICHES.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={niches.includes(item) ? "active" : ""}
                    onClick={() => toggle(niches, item, setNiches)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <label>TOTAL BUDGET</label>
              <div className="option-pills">
                {BUDGETS.map((item) => (
                  <button
                    type="button"
                    key={item}
                    className={budget === item ? "active" : ""}
                    onClick={() => setBudget(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>

              <label>TIMELINE</label>
              <div className="create-campaign-dates">
                <label className="create-campaign-date-field">
                  <span>Start</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </label>
                <label className="create-campaign-date-field">
                  <span>End</span>
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </label>
              </div>

              <div className="create-campaign-review">
                <small>READY TO PUBLISH</small>
                <strong>{name.trim() || "Untitled campaign"}</strong>
                <span>
                  {objective} · {deliverables.slice(0, 2).join(", ") || "Reel"} · {budget}
                </span>
              </div>
            </>
          )}

          {error ? <p className="create-campaign-error">{error}</p> : null}
        </div>

        <div className="create-campaign-actions">
          {step > 0 ? (
            <button type="button" className="create-campaign-back" onClick={() => setStep((s) => (s - 1) as Step)}>
              Back
            </button>
          ) : (
            <button type="button" className="create-campaign-back" onClick={onClose}>
              Cancel
            </button>
          )}
          <button
            type="button"
            className="apply-button"
            disabled={!canContinue || busy}
            onClick={() => {
              if (step < 2) setStep((s) => (s + 1) as Step);
              else void publish();
            }}
          >
            {busy ? "Publishing…" : step === 2 ? "Publish campaign" : "Continue"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
