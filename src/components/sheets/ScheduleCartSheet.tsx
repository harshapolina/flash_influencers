import { useEffect, useState } from "react";
import { formatInr } from "../../data";
import { api } from "../../lib/api";
import { Icon } from "../../lib/icons";
import type { ScheduleCartItem } from "../../types";

/** Multi-creator schedule cart using existing bottom-sheet chrome. */
export function ScheduleCartSheet({
  onClose,
  onSubmitted,
}: {
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [items, setItems] = useState<ScheduleCartItem[]>([]);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const data = await api.getCart();
      setItems(data.cart.items);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load cart");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const remove = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      const data = await api.removeCartItem(id);
      setItems(data.cart.items);
      setTotal(data.cart.items.reduce((sum, item) => sum + item.price, 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove item");
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await api.submitCart();
      onSubmitted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit cart");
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
            <span>SCHEDULE CART</span>
            <h2>Request creators</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </header>
        <p style={{ margin: "0 0 12px", opacity: 0.75 }}>
          Each creator accepts independently. Payment starts after acceptance.
        </p>
        {error ? <p className="booking-error">{error}</p> : null}
        <div className="flow-inline-list" style={{ display: "grid", gap: 10 }}>
          {items.length === 0 ? (
            <p>Your schedule cart is empty.</p>
          ) : (
            items.map((item) => (
              <article
                key={item.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr auto",
                  gap: 8,
                  alignItems: "center",
                }}
              >
                <div>
                  <strong>{item.creatorName || `Creator #${item.creatorId}`}</strong>
                  <small style={{ display: "block" }}>
                    {item.deliverable} · {item.date}
                    {item.time ? ` · ${item.time}` : ""} · {formatInr(item.price)}
                  </small>
                </div>
                <button type="button" disabled={busy} onClick={() => void remove(item.id)}>
                  Remove
                </button>
              </article>
            ))
          )}
        </div>
        <div style={{ marginTop: 16, display: "grid", gap: 8 }}>
          <strong>Estimated total · {formatInr(total)}</strong>
          <button
            type="button"
            className="apply-button"
            disabled={busy || items.length === 0}
            onClick={() => void submit()}
          >
            {busy ? "Sending…" : `Send ${items.length} request${items.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
