/**
 * Lightweight security smoke checks (no DB required).
 * Run: node scripts/security-smoke.mjs
 */
import { createHmac, timingSafeEqual } from "node:crypto";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function safeEqualHex(a, b) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

const secret = "test_webhook_secret";
const body = JSON.stringify({
  event: "payment.captured",
  payload: { payment: { entity: { id: "pay_1", order_id: "order_1" } } },
});
const sig = createHmac("sha256", secret).update(body).digest("hex");
assert(safeEqualHex(sig, sig), "signature self-check");
assert(!safeEqualHex(sig, "0".repeat(sig.length)), "rejects wrong signature");

const orderId = "order_abc";
const paymentId = "pay_xyz";
const checkoutSig = createHmac("sha256", "rzp_test_secret")
  .update(`${orderId}|${paymentId}`)
  .digest("hex");
assert(checkoutSig.length === 64, "checkout signature length");

console.log("security-smoke: ok");
