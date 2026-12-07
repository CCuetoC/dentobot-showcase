export const MERCADO_PAGO_SIGNATURE_MAX_AGE_SECONDS = 5 * 60;

export function isFreshMercadoPagoSignatureTimestamp(
  value: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!/^\d{1,12}$/.test(value)) return false;
  const timestamp = Number(value);
  return Number.isSafeInteger(timestamp)
    && Math.abs(nowSeconds - timestamp) <= MERCADO_PAGO_SIGNATURE_MAX_AGE_SECONDS;
}
