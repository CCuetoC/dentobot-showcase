export type PrepaidPlanId = 'pass_1m' | 'pass_3m' | 'pass_6m' | 'pass_1y';

export interface PrepaidPlan {
  id: PrepaidPlanId;
  days: number;
  amountPen: number;
  title: string;
}

export const PREPAID_PLANS: Readonly<Record<PrepaidPlanId, PrepaidPlan>> = {
  pass_1m: { id: 'pass_1m', days: 30, amountPen: 99, title: 'DentoBot - Pase de acceso por 30 días' },
  pass_3m: { id: 'pass_3m', days: 90, amountPen: 274, title: 'DentoBot - Pase de acceso por 90 días' },
  pass_6m: { id: 'pass_6m', days: 180, amountPen: 524, title: 'DentoBot - Pase de acceso por 180 días' },
  pass_1y: { id: 'pass_1y', days: 365, amountPen: 999, title: 'DentoBot - Pase de acceso por 365 días' },
};

export function getPrepaidPlan(planId: unknown): PrepaidPlan | null {
  if (typeof planId !== 'string' || !Object.hasOwn(PREPAID_PLANS, planId)) return null;
  return PREPAID_PLANS[planId as PrepaidPlanId];
}

export interface TemporaryProductionPriceOverride {
  enabled: boolean;
  environment: 'test' | 'production';
  tenantId?: string | null;
  amountPen?: number | null;
  expiresAtMs?: number | null;
  nowMs?: number;
}

/**
 * Applies a short-lived, tenant-scoped price only for an explicitly enabled
 * production test. The normal commercial plans remain the default, and the
 * browser still cannot choose the amount.
 */
export function applyTemporaryProductionTestPrice(
  plan: PrepaidPlan,
  dentistId: string,
  override: TemporaryProductionPriceOverride,
): PrepaidPlan {
  const nowMs = override.nowMs ?? Date.now();
  const amountPen = override.amountPen;
  const expiresAtMs = override.expiresAtMs;
  const isValid = override.enabled
    && override.environment === 'production'
    && plan.id === 'pass_1m'
    && override.tenantId?.trim() === dentistId
    && Number.isFinite(amountPen)
    && Number(amountPen) > 0
    && Number(amountPen) <= 10
    && Number.isFinite(expiresAtMs)
    && Number(expiresAtMs) > nowMs;
  if (!isValid) return plan;
  return { ...plan, amountPen: Number(amountPen) };
}

export function prepaidPlanIds(): PrepaidPlanId[] {
  return Object.keys(PREPAID_PLANS) as PrepaidPlanId[];
}

export function prepaidExternalReference(intentId: string): string {
  return `dbp_${intentId.replaceAll('-', '')}`;
}

export function prepaidCheckoutUrl(input: {
  environment: 'test' | 'production';
  initPoint?: unknown;
  sandboxInitPoint?: unknown;
}): string | null {
  const candidate = input.environment === 'test' ? input.sandboxInitPoint : input.initPoint;
  return typeof candidate === 'string' && candidate.trim().length > 0 ? candidate : null;
}

export function buildPrepaidPreferencePayload(input: {
  plan: PrepaidPlan;
  externalReference: string;
  intentId: string;
  webhookUrl: string;
  backUrl: string;
}) {
  return {
    items: [{
      title: input.plan.title,
      quantity: 1,
      currency_id: 'PEN',
      unit_price: input.plan.amountPen,
    }],
    external_reference: input.externalReference,
    metadata: { intent_id: input.intentId, plan_id: input.plan.id },
    notification_url: input.webhookUrl,
    back_urls: { success: input.backUrl },
  };
}
