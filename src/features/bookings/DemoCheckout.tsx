import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatInr } from "../../data";
import { Icon } from "../../lib/icons";
import "./bookings.css";

export type PayMethod = "upi" | "card" | "netbanking";

const METHODS: { id: PayMethod; label: string; hint: string }[] = [
  { id: "upi", label: "UPI", hint: "GPay, PhonePe, Paytm" },
  { id: "card", label: "Card", hint: "Visa, Mastercard, RuPay" },
  { id: "netbanking", label: "Netbanking", hint: "All major banks" },
];

/**
 * Stand-in for the Razorpay checkout. Same shape as the real flow (pick method → processing → success),
 * so swapping in Razorpay later only replaces `pay()`.
 */
export function DemoCheckout({
  amount,
  title,
  subtitle,
  onPaid,
  onCancel,
}: {
  amount: number;
  title: string;
  subtitle?: string;
  onPaid: (method: PayMethod) => void | Promise<void>;
  onCancel: () => void;
}) {
  const [method, setMethod] = useState<PayMethod>("upi");
  const [phase, setPhase] = useState<"choose" | "processing" | "failed">("choose");
  const [step, setStep] = useState(0);
  const paidRef = useRef(onPaid);
  paidRef.current = onPaid;

  useEffect(() => {
    if (phase !== "processing") return;
    const timers = [
      window.setTimeout(() => setStep(1), 700),
      window.setTimeout(() => setStep(2), 1400),
      window.setTimeout(() => void paidRef.current(method), 2100),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, [phase, method]);

  return createPortal(
    <div className="sheet-layer ob-checkout-layer" onClick={(e) => { e.stopPropagation(); if (phase !== "processing") onCancel(); }}>
      <div className="bottom-sheet ob-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span className="ob-eyebrow">SECURE CHECKOUT · DEMO</span>
            <h2>{title}</h2>
          </div>
          {phase !== "processing" && (
            <button type="button" onClick={onCancel} aria-label="Close">
              <Icon name="close" />
            </button>
          )}
        </header>
        <div className="ob-pay-amount">
          <small>AMOUNT</small>
          <strong>{formatInr(amount)}</strong>
          {subtitle && <p>{subtitle}</p>}
        </div>

        {phase === "processing" ? (
          <ol className="ob-pay-steps" aria-live="polite">
            {["Contacting your bank", "Authorising payment", "Securing in escrow"].map((label, i) => (
              <li key={label} className={step > i ? "done" : step === i ? "now" : ""}>
                <i>{step > i ? <Icon name="check" size={11} /> : step === i ? <b className="ob-spin dark" /> : null}</i>
                {label}
              </li>
            ))}
          </ol>
        ) : (
          <>
            <div className="ob-methods" role="radiogroup" aria-label="Payment method">
              {METHODS.map((m) => (
                <button key={m.id} type="button" role="radio" aria-checked={method === m.id}
                  className={method === m.id ? "active" : ""} onClick={() => setMethod(m.id)}>
                  <i />
                  <p>
                    <strong>{m.label}</strong>
                    <small>{m.hint}</small>
                  </p>
                </button>
              ))}
            </div>
            {phase === "failed" && <p className="booking-error">Payment didn't go through (demo). Nothing was charged — try again.</p>}
            <button className="apply-button" type="button" onClick={() => { setStep(0); setPhase("processing"); }}>
              Pay {formatInr(amount)}
            </button>
            <button className="ob-link" type="button" onClick={() => setPhase("failed")}>
              Simulate a failed payment
            </button>
            <p className="ob-small center">
              <Icon name="shield" size={11} /> Held by Orbitly — released only when you approve the work.
            </p>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
