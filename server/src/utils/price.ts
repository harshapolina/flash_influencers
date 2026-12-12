/** Short price label brands see ("₹7.5K", "₹28K"). Never rounds up: if a price doesn't fit
 * one decimal of thousands it is shown in full ("₹12,650"). */
export function priceLabel(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "₹0";
  if (value < 1000) return `₹${Math.round(value)}`;
  const tenths = value / 100;
  if (Number.isInteger(tenths)) return `₹${(value / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}
