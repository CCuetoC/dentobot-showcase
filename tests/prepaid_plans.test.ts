import { assertEquals, assertNotEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  applyTemporaryProductionTestPrice,
  buildPrepaidPreferencePayload,
  getPrepaidPlan,
  prepaidCheckoutUrl,
  prepaidExternalReference,
  prepaidPlanIds,
  PREPAID_PLANS,
} from '../supabase/functions/_shared/prepaid-plans.ts';

Deno.test('aplica el precio temporal solo al tenant y plan permitidos mientras no expire', () => {
  const testPlan = applyTemporaryProductionTestPrice(PREPAID_PLANS.pass_1m, 'luis-tenant', {
    enabled: true,
    environment: 'production',
    tenantId: 'luis-tenant',
    amountPen: 5,
    expiresAtMs: 2_000,
    nowMs: 1_000,
  });
  assertEquals(testPlan.amountPen, 5);
  assertEquals(applyTemporaryProductionTestPrice(PREPAID_PLANS.pass_3m, 'luis-tenant', {
    enabled: true,
    environment: 'production',
    tenantId: 'luis-tenant',
    amountPen: 5,
    expiresAtMs: 2_000,
    nowMs: 1_000,
  }).amountPen, 274);
});

Deno.test('ignora el precio temporal fuera del tenant, en test o después de expirar', () => {
  const base = PREPAID_PLANS.pass_1m;
  const input = {
    enabled: true,
    environment: 'production' as const,
    tenantId: 'luis-tenant',
    amountPen: 5,
    expiresAtMs: 2_000,
    nowMs: 1_000,
  };
  assertEquals(applyTemporaryProductionTestPrice(base, 'otro-tenant', input).amountPen, 99);
  assertEquals(applyTemporaryProductionTestPrice(base, 'luis-tenant', { ...input, environment: 'test' }).amountPen, 99);
  assertEquals(applyTemporaryProductionTestPrice(base, 'luis-tenant', { ...input, nowMs: 2_000 }).amountPen, 99);
  assertEquals(applyTemporaryProductionTestPrice(base, 'luis-tenant', { ...input, amountPen: 11 }).amountPen, 99);
});

Deno.test('define los cuatro pases aprobados con moneda implícita PEN', () => {
  assertEquals(prepaidPlanIds(), ['pass_1m', 'pass_3m', 'pass_6m', 'pass_1y']);
  assertEquals(Object.values(PREPAID_PLANS).map((plan) => [plan.days, plan.amountPen]), [[30, 99], [90, 274], [180, 524], [365, 999]]);
});

Deno.test('rechaza plan desconocido y no permite valores del cliente', () => {
  assertEquals(getPrepaidPlan('pass_2m'), null);
  assertEquals(getPrepaidPlan({ id: 'pass_1m', amountPen: 1 }), null);
  const plan = getPrepaidPlan('pass_1m');
  assertNotEquals(plan, null);
  assertEquals(plan?.amountPen, 99);
  assertEquals(plan?.days, 30);
});

Deno.test('la referencia prepaga es corta, opaca y no contiene datos del tenant', () => {
  const reference = prepaidExternalReference('123e4567-e89b-12d3-a456-426614174000');
  assertEquals(reference.length, 36);
  assertEquals(reference.startsWith('dbp_'), true);
  assertEquals(reference.includes('pass_'), false);
  assertEquals(reference.includes('dentista'), false);
});

Deno.test('usa sandbox_init_point en test y init_point en producción', () => {
  const points = {
    initPoint: 'https://www.mercadopago.com.pe/checkout/production',
    sandboxInitPoint: 'https://sandbox.mercadopago.com.pe/checkout/test',
  };
  assertEquals(prepaidCheckoutUrl({ environment: 'test', ...points }), points.sandboxInitPoint);
  assertEquals(prepaidCheckoutUrl({ environment: 'production', ...points }), points.initPoint);
  assertEquals(prepaidCheckoutUrl({ environment: 'test', initPoint: points.initPoint }), null);
});

Deno.test('el payload de Preference API usa el plan server-side y moneda PEN', () => {
  const plan = PREPAID_PLANS.pass_3m;
  const payload = buildPrepaidPreferencePayload({
    plan,
    externalReference: 'dbp_intencion_opaca',
    intentId: 'intent-123',
    webhookUrl: 'https://example.test/webhook',
    backUrl: 'https://example.test/return',
  });
  assertEquals(payload.items[0], {
    title: plan.title,
    quantity: 1,
    currency_id: 'PEN',
    unit_price: 274,
  });
  assertEquals(payload.metadata, { intent_id: 'intent-123', plan_id: 'pass_3m' });
  assertEquals(payload.notification_url, 'https://example.test/webhook');
  assertEquals(payload.back_urls.success, 'https://example.test/return');
});
