export type PrepaidRefundDisposition = 'none' | 'full' | 'review';

interface RefundInput {
  status: unknown;
  chargedAmount?: unknown;
  refundedAmount?: unknown;
}

function finiteAmount(value: unknown): number | null {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

/**
 * A partial refund, chargeback or mediation is never converted into a full
 * access revocation automatically. Missing provider totals are treated as a
 * manual-review case instead of guessing the amount to revoke.
 */
export function prepaidRefundDisposition(input: RefundInput): PrepaidRefundDisposition {
  const status = String(input.status || '').trim().toLowerCase();
  if (['charged_back', 'in_mediation', 'partially_refunded'].includes(status)) return 'review';

  const chargedAmount = finiteAmount(input.chargedAmount);
  const refundedAmount = finiteAmount(input.refundedAmount);
  if (refundedAmount !== null && refundedAmount > 0) {
    if (chargedAmount === null || refundedAmount < chargedAmount) return 'review';
    return 'full';
  }

  return status === 'refunded' ? 'full' : 'none';
}
