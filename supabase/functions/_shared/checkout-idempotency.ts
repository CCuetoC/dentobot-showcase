export const CHECKOUT_IDEMPOTENCY_KEY_MAX_LENGTH = 128;

const CHECKOUT_IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]+$/;

export type CheckoutIdempotencyKeyResult =
  | { valid: true; key: string | null }
  | { valid: false; key: null };

/**
 * Normalizes the opaque client key without accepting values that could alter
 * a PostgREST filter or create unbounded metadata.
 */
export function parseCheckoutIdempotencyKey(
  input: string | null | undefined,
): CheckoutIdempotencyKeyResult {
  const key = input?.trim() || "";
  if (!key) return { valid: true, key: null };
  if (
    key.length > CHECKOUT_IDEMPOTENCY_KEY_MAX_LENGTH ||
    !CHECKOUT_IDEMPOTENCY_KEY_PATTERN.test(key)
  ) {
    return { valid: false, key: null };
  }
  return { valid: true, key };
}
