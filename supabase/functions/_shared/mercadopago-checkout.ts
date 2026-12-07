/**
 * The default remains enabled for backwards-compatible deployments. An
 * explicit false is the emergency stop; all other values fail open only for
 * this non-secret feature flag and are visible in deployment configuration.
 */
export function isMercadoPagoCheckoutEnabled(value: string | null | undefined): boolean {
  return value?.trim().toLowerCase() !== 'false';
}
