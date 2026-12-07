const PRICE_MIN = 0.01;
const PRICE_MAX = 100000;

export const currencySymbol = (currency) =>
  currency === "USD" ? "$" : currency === "EUR" ? "€" : "S/";

const formatNumber = (value, options = {}) =>
  new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...options,
  }).format(Number(value || 0));

export const formatMoney = (amount, currency) =>
  `${currencySymbol(currency)} ${formatNumber(amount)}`;

/** Returns null for empty, invalid, or ambiguous localized input. */
export const parsePrecioInput = (raw) => {
  if (typeof raw !== "string" || raw.trim() === "" || raw.includes(",")) {
    return null;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value >= PRICE_MIN && value <= PRICE_MAX
    ? value
    : null;
};
