import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import { formatInr } from "../../data";
import type { Booking } from "../../types";

/**
 * Payment sheet using existing bottom-sheet styling.
 * Razorpay checkout when keys configured; otherwise explicit DEV settle (never silent).
 */
export function PaymentCheckout({
  booking,
  onPaid,
  onClose,
}: {
  booking: Booking;
  onPaid: (booking: Booking) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"unknown" | "razorpay" | "dev">("unknown");
  const [note, setNote] = useState("");

  useEffect(() => {
    void api
      .paymentsStatus()
      .then((s) => setMode(s.configured ? "razorpay" : "dev"))
      .catch(() => setMode("dev"));
  }, []);

  const pay = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const order = await api.createPaymentOrder(booking.id);
      if (order.mode === "razorpay" && order.orderId && order.keyId) {
        // Razorpay Checkout script — load on demand when configured.
        await loadRazorpay();
        const Razorpay = (window as unknown as { Razorpay?: new (opts: object) => { open: () => void } })
          .Razorpay;
        if (!Razorpay) {
          setError("Razorpay checkout script unavailable. Check network / CSP.");
          return;
        }
        await new Promise<void>((resolve, reject) => {
          const rzp = new Razorpay({
            key: order.keyId,
            amount: order.amount,
            currency: order.currency || "INR",
            order_id: order.orderId,
            name: "Orbitly",
            description: booking.deliverable,
            handler: async (response: {
              razorpay_order_id: string;
              razorpay_payment_id: string;
              razorpay_signature: string;
            }) => {
              try {
                const verified = await api.verifyPayment({
                  bookingId: booking.id,
                  ...response,
                });
                onPaid(verified.booking);
                resolve();
              } catch (err) {
                reject(err);
              }
            },
            modal: { ondismiss: () => reject(new Error("Checkout closed")) },
          });
          rzp.open();
        });
      } else {
        setNote(
          "Razorpay keys are not configured. Development settle marks payment as received for testing only — not a real charge.",
        );
        const settled = await api.devSettlePayment(booking.id);
        onPaid(settled.booking);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-layer" onClick={onClose}>
      <div className="bottom-sheet booking-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <header>
          <div>
            <span>PAYMENT</span>
            <h2>Confirm collaboration payment</h2>
          </div>
          <button type="button" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div className="book-person">
          <p>
            <strong>{booking.creatorName || "Creator"}</strong>
            <small>{booking.deliverable}</small>
          </p>
          <span>{formatInr(booking.price)}</span>
        </div>
        <p className="maps-picker-hint">
          {mode === "razorpay"
            ? "Pay securely with UPI or card via Razorpay."
            : "Test mode — Razorpay is not configured on this server."}
        </p>
        {note ? <p className="maps-picker-hint">{note}</p> : null}
        {error ? <p className="booking-error">{error}</p> : null}
        <button className="apply-button" type="button" disabled={busy} onClick={() => void pay()}>
          {busy ? "Processing…" : mode === "razorpay" ? "Pay now" : "Dev settle (test only)"}
        </button>
        <p className="booking-note">
          <Icon name="shield" size={13} /> Creator earnings stay pending payout until settlement
        </p>
      </div>
    </div>
  );
}

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Razorpay"));
    document.body.appendChild(script);
  });
}
