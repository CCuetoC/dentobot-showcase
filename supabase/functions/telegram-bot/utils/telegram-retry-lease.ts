export const TELEGRAM_PROCESSING_LEASE_MS = 15 * 60 * 1000;

export function leaseProcesamientoTelegramExpirado(
  processingStartedAt: string | null,
  now = new Date(),
): boolean {
  if (!processingStartedAt) return false;

  const startedAtMs = Date.parse(processingStartedAt);
  if (!Number.isFinite(startedAtMs)) return false;

  return now.getTime() - startedAtMs >= TELEGRAM_PROCESSING_LEASE_MS;
}
