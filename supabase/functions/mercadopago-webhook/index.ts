import { parseSubscriptionReference, type SubscriptionReference } from '../_shared/subscription-reference.ts';
import { redondearDinero } from '../_shared/money.ts';
import { validatePaymentAmount } from '../_shared/payment-validation.ts';
import {
  integrationsForNotificationType,
  isMerchantOrderNotification,
  normalizeMercadoPagoNotificationType,
} from '../_shared/mercadopago-webhook-routing.ts';
import { prepaidPaymentStatus } from '../_shared/mercadopago-payment-status.ts';
import { prepaidRefundDisposition } from '../_shared/mercadopago-refund.ts';
import { debeActualizarSuscripcion } from '../_shared/subscription-state.ts';
import {
  resolveMercadoPagoEnvironment,
  resolveMercadoPagoNotificationEnvironment,
  type MercadoPagoEnvironment,
} from '../_shared/mercadopago-environment.ts';
import { isFreshMercadoPagoSignatureTimestamp } from '../_shared/mercadopago-signature.ts';
import {
  FETCH_TIMEOUTS_MS,
  fetchConTimeout,
} from '../_shared/fetch-timeout.ts';
import { captureSentryException } from '../_shared/observability.ts';

type JsonObject = Record<string, unknown>;

interface MercadoPagoNotification {
  id?: string | number;
  type?: string;
  action?: string;
  live_mode?: boolean;
  data?: { id?: string | number };
}

interface MercadoPagoResource extends JsonObject {
  id?: string | number;
  status?: string;
  status_detail?: string;
  external_reference?: string | null;
  payment_method_id?: string | null;
  payment_type_id?: string | null;
  transaction_amount?: number | string | null;
  currency_id?: string | null;
  date_created?: string | null;
  auto_recurring?: { frequency?: number; frequency_type?: string; transaction_amount?: number | string | null; currency_id?: string | null; end_date?: string | null };
  transactions?: {
    payments?: Array<{
      id?: string | number;
      status?: string;
      status_detail?: string;
      amount?: number | string | null;
      payment_method?: { id?: string | null; type?: string | null };
    }>;
  };
  preapproval_id?: string | null;
  payment?: { id?: string | number; status?: string; status_detail?: string } | null;
  summarized?: { charged_amount?: number; charged_amount_refunded?: number } | null;
}

interface PrepaidPaymentIntent {
  id: string;
  dentista_id: string;
  suscripcion_id: string;
  plan_id: string;
  dias_pase: number;
  monto: number | string;
  moneda: string;
  estado: string;
  payment_id?: string | null;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-signature, x-request-id',
  'Content-Type': 'application/json; charset=utf-8',
};

function json(body: JsonObject, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function getRequiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function getOptionalEnv(name: string): string | null {
  const value = Deno.env.get(name)?.trim();
  return value || null;
}

type MercadoPagoIntegration = 'orders' | 'checkout_pro' | 'subscriptions';

function mercadoPagoSecret(
  name: 'ACCESS_TOKEN' | 'WEBHOOK_SECRET',
  integration: MercadoPagoIntegration = 'orders',
  environment: MercadoPagoEnvironment,
): string {
  const suffix = environment === 'production' ? 'PROD' : 'TEST';
  const prefix = integration === 'subscriptions'
    ? 'MERCADOPAGO_SUBSCRIPTIONS_'
    : integration === 'checkout_pro'
      ? 'MERCADOPAGO_CHECKOUT_PRO_'
      : 'MERCADOPAGO_';
  return getRequiredEnv(`${prefix}${name}_${suffix}`);
}

function mercadoPagoOptionalSecret(
  name: 'ACCESS_TOKEN' | 'WEBHOOK_SECRET',
  integration: MercadoPagoIntegration,
  environment: MercadoPagoEnvironment,
): string | null {
  const suffix = environment === 'production' ? 'PROD' : 'TEST';
  const prefix = integration === 'subscriptions'
    ? 'MERCADOPAGO_SUBSCRIPTIONS_'
    : integration === 'checkout_pro'
      ? 'MERCADOPAGO_CHECKOUT_PRO_'
      : 'MERCADOPAGO_';
  return getOptionalEnv(`${prefix}${name}_${suffix}`);
}

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toHex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
}

function secureEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return result === 0;
}

function parseSignature(value: string): { timestamp: string; hash: string } | null {
  const parts = new Map(value.split(',').map((part) => {
    const separator = part.indexOf('=');
    return separator > 0 ? [part.slice(0, separator).trim(), part.slice(separator + 1).trim()] : ['', ''];
  }));
  const timestamp = parts.get('ts');
  const hash = parts.get('v1');
  return timestamp && hash ? { timestamp, hash } : null;
}

async function validateSignature(
  request: Request,
  dataId: string,
  integrations: MercadoPagoIntegration[],
  environment: MercadoPagoEnvironment,
): Promise<MercadoPagoIntegration | null> {
  const signature = parseSignature(request.headers.get('x-signature') || '');
  const requestId = request.headers.get('x-request-id') || '';
  if (!signature || !requestId || !dataId || !isFreshMercadoPagoSignatureTimestamp(signature.timestamp)) return null;

  const manifest = `id:${dataId};request-id:${requestId};ts:${signature.timestamp};`;
  for (const integration of integrations) {
    const secret = mercadoPagoOptionalSecret('WEBHOOK_SECRET', integration, environment);
    if (!secret) continue;
    const expected = await hmacHex(secret, manifest);
    if (secureEqual(expected, signature.hash)) return integration;
  }
  return null;
}

async function mercadoPagoFetch(
  path: string,
  integration: MercadoPagoIntegration,
  environment: MercadoPagoEnvironment,
  init: RequestInit = {},
): Promise<JsonObject> {
  const token = mercadoPagoSecret('ACCESS_TOKEN', integration, environment);
  const response = await fetchConTimeout(`https://api.mercadopago.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  }, FETCH_TIMEOUTS_MS.mercadoPago, 'MERCADOPAGO_API_TIMEOUT');
  const body = await response.json().catch(() => ({})) as JsonObject;
  if (!response.ok) {
    throw new Error(`Mercado Pago API ${response.status}: ${String(body.message || body.error || 'request_failed')}`);
  }
  return body;
}

async function supabaseFetch(path: string, init: RequestInit = {}): Promise<JsonObject | JsonObject[]> {
  const url = getRequiredEnv('SUPABASE_URL');
  const serviceRole = getRequiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const response = await fetchConTimeout(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceRole,
      Authorization: `Bearer ${serviceRole}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  }, FETCH_TIMEOUTS_MS.supabase, 'SUPABASE_REST_TIMEOUT');
  const text = await response.text();
  const body = text ? JSON.parse(text) as JsonObject | JsonObject[] : {};
  if (!response.ok) throw new Error(`Supabase REST ${response.status}: ${text.slice(0, 300)}`);
  return body;
}

function addPeriod(periodo: 'mensual' | 'anual'): string {
  const date = new Date();
  if (periodo === 'anual') date.setUTCFullYear(date.getUTCFullYear() + 1);
  else date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString();
}

function paymentStatus(status: unknown): 'aprobado' | 'reembolsado' | 'rechazado' | 'pendiente' {
  const normalized = String(status || '').toLowerCase();
  if (['approved', 'processed', 'accredited'].includes(normalized)) return 'aprobado';
  if (normalized === 'refunded') return 'reembolsado';
  if (['rejected', 'cancelled', 'cancelled_by_user'].includes(normalized)) return 'rechazado';
  return 'pendiente';
}

async function findPrepaidIntent(externalReference: string): Promise<PrepaidPaymentIntent | null> {
  const rows = await supabaseFetch(
    `mercadopago_payment_intents?external_reference=eq.${encodeURIComponent(externalReference)}&select=id,dentista_id,suscripcion_id,plan_id,dias_pase,monto,moneda,estado,payment_id&limit=1`,
  ) as JsonObject[];
  const row = rows[0];
  return row?.id && row.dentista_id && row.suscripcion_id
    ? row as unknown as PrepaidPaymentIntent
    : null;
}

async function recordPrepaidPaymentAttempt(
  resource: MercadoPagoResource,
  notificationId: string,
  intent: PrepaidPaymentIntent,
  environment: MercadoPagoEnvironment,
  reviewReason?: string,
): Promise<void> {
  const paymentId = resource.id ? String(resource.id) : null;
  if (!paymentId) throw new Error('PAYMENT_ID_MISSING');
  const amount = Number(resource.transaction_amount ?? resource.summarized?.charged_amount);
  const attemptPayload = {
    provider_status: resource.status || null,
    status_detail: resource.status_detail || null,
    monto: Number.isFinite(amount) ? amount : null,
    moneda: resource.currency_id || intent.moneda || null,
    metodo: resource.payment_type_id || resource.payment_method_id || null,
    metadata: {
      environment,
      review_reason: reviewReason || null,
      refunded_amount: resource.summarized?.charged_amount_refunded ?? null,
      charged_amount: resource.summarized?.charged_amount ?? null,
    },
  };
  await supabaseFetch('mercadopago_payment_attempts?on_conflict=provider_payment_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({
      intencion_pago_id: intent.id,
      dentista_id: intent.dentista_id,
      provider_payment_id: paymentId,
      provider_event_id: notificationId,
      ...attemptPayload,
    }),
  });
  // Only refresh the mutable status fields when the immutable ownership fields
  // already match this intent. A conflicting payment ID is never reassigned.
  await supabaseFetch(
    `mercadopago_payment_attempts?provider_payment_id=eq.${encodeURIComponent(paymentId)}&intencion_pago_id=eq.${encodeURIComponent(intent.id)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(attemptPayload),
    },
  );
}

async function persistPrepaidPayment(
  resource: MercadoPagoResource,
  notificationId: string,
  intent: PrepaidPaymentIntent,
  environment: MercadoPagoEnvironment,
): Promise<void> {
  const paymentId = resource.id ? String(resource.id) : null;
  if (!paymentId) throw new Error('PAYMENT_ID_MISSING');
  const state: PrepaidPaymentIntent['estado'] = prepaidPaymentStatus(resource.status);
  const refundDisposition = prepaidRefundDisposition({
    status: resource.status,
    chargedAmount: resource.summarized?.charged_amount ?? resource.transaction_amount,
    refundedAmount: resource.summarized?.charged_amount_refunded,
  });
  await recordPrepaidPaymentAttempt(
    resource,
    notificationId,
    intent,
    environment,
    refundDisposition === 'review' ? 'partial_or_ambiguous_refund' : undefined,
  );
  if (refundDisposition === 'full') {
    await supabaseFetch('rpc/revocar_pago_prepago', {
      method: 'POST',
      body: JSON.stringify({
        p_intencion_id: intent.id,
        p_payment_id: paymentId,
        p_event_id: notificationId,
      }),
    });
    return;
  }
  if (refundDisposition === 'review') {
    console.warn(JSON.stringify({
      level: 'warn',
      event: 'mercadopago_prepaid_refund_manual_review',
      intent_id: intent.id,
      provider_payment_id: paymentId,
      provider_status: resource.status || null,
    }));
    return;
  }
  const amount = resource.transaction_amount;
  const invalid = validatePaymentAmount({
    amount,
    currency: resource.currency_id,
    expectedAmount: Number(intent.monto),
    expectedCurrency: intent.moneda,
  });
  if (invalid) {
    console.warn(JSON.stringify({ level: 'warn', event: 'mercadopago_prepaid_payment_rejected_by_contract', reason: invalid, provider_event_id: notificationId }));
    return;
  }
  if (state === 'aprobado') {
    await supabaseFetch('rpc/aplicar_pago_prepago', {
      method: 'POST',
      body: JSON.stringify({
        p_intencion_id: intent.id,
        p_payment_id: paymentId,
        p_event_id: notificationId,
        p_amount: amount,
        p_currency: resource.currency_id,
        p_method: resource.payment_type_id === 'yape' ? 'yape' : 'tarjeta',
      }),
    });
    return;
  }
  console.log(JSON.stringify({
    level: 'info',
    event: 'mercadopago_prepaid_payment_attempt_recorded',
    intent_id: intent.id,
    provider_payment_id: paymentId,
    provider_status: resource.status || null,
  }));
}

function configuredSubscriptionAmount(period: SubscriptionReference['period']): number | null {
  const variable = period === 'mensual'
    ? 'MERCADOPAGO_MONTHLY_PRICE_PEN'
    : 'MERCADOPAGO_ANNUAL_PRICE_PEN';
  const amount = Number(Deno.env.get(variable));
  return Number.isFinite(amount) && amount > 0 ? redondearDinero(amount) : null;
}

function validateSubscriptionPayment(resource: MercadoPagoResource, reference: SubscriptionReference): string | null {
  const expectedAmount = configuredSubscriptionAmount(reference.period);
  if (expectedAmount === null) return 'SUBSCRIPTION_PRICE_NOT_CONFIGURED';
  const amount = resource.transaction_amount ?? resource.summarized?.charged_amount ?? resource.auto_recurring?.transaction_amount;
  const currency = resource.currency_id ?? resource.auto_recurring?.currency_id ?? 'PEN';
  return validatePaymentAmount({ amount, currency, expectedAmount, expectedCurrency: 'PEN' });
}

async function updateSubscription(
  reference: SubscriptionReference,
  update: JsonObject,
): Promise<void> {
  const existing = await supabaseFetch(
    `suscripciones?id=eq.${reference.subscriptionId}&dentista_id=eq.${reference.dentistId}&select=id,estado&limit=1`,
  ) as JsonObject[];
  const id = existing[0]?.id;
  if (!id) throw new Error('SUBSCRIPTION_CORRELATION_NOT_FOUND');
  if (!debeActualizarSuscripcion(String(existing[0]?.estado || ''))) {
    console.log(JSON.stringify({
      level: 'info',
      event: 'mercadopago_subscription_update_skipped_exempt',
      subscription_id: String(id),
    }));
    return;
  }
  await supabaseFetch(`suscripciones?id=eq.${String(id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      proveedor: 'mercado_pago',
      periodo: reference.period,
      ...update,
    }),
  });
}

async function persistPayment(
  resource: MercadoPagoResource,
  notificationId: string,
  reference: SubscriptionReference,
): Promise<void> {
  const providerPaymentId = resource.id ? String(resource.id) : null;
  if (!providerPaymentId) throw new Error('PAYMENT_ID_MISSING');

  const existing = await supabaseFetch(
    `pagos?proveedor=eq.mercado_pago&proveedor_pago_id=eq.${encodeURIComponent(providerPaymentId)}&select=id&limit=1`,
  ) as JsonObject[];
  const estado = paymentStatus(resource.status);
  const amount = Number(resource.transaction_amount || 0);
  const payment = {
    dentista_id: reference.dentistId,
    suscripcion_id: reference.subscriptionId,
    proveedor: 'mercado_pago',
    proveedor_pago_id: providerPaymentId,
    proveedor_evento_id: notificationId,
    metodo: reference.method,
    periodo: reference.period,
    monto: Number.isFinite(amount) ? amount : 0,
    moneda: resource.currency_id || 'PEN',
    estado,
    metadata: {
      notification_type: 'payment',
      status: resource.status || null,
      status_detail: resource.status_detail || null,
    },
  };

  if (existing[0]?.id) {
    await supabaseFetch(`pagos?id=eq.${String(existing[0].id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ ...payment, proveedor_evento_id: notificationId }),
    });
  } else {
    await supabaseFetch('pagos', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(payment),
    });
  }

  if (estado === 'aprobado') {
    await updateSubscription(reference, {
      estado: 'activa',
      fecha_fin: reference.method === 'yape' ? addPeriod(reference.period) : null,
    });
  } else if (estado === 'rechazado') {
    await updateSubscription(reference, { estado: 'impaga' });
  }
}

async function persistAuthorizedPayment(
  resource: MercadoPagoResource,
  notificationId: string,
  reference: SubscriptionReference,
): Promise<void> {
  const payment = resource.payment || {};
  await persistPayment({
    ...resource,
    id: payment.id || resource.id,
    status: payment.status || resource.status,
    status_detail: payment.status_detail || resource.status_detail,
    transaction_amount: resource.transaction_amount || resource.summarized?.charged_amount,
  }, notificationId, reference);
}

async function handleNotification(request: Request): Promise<Response> {
  const notification = await request.json() as MercadoPagoNotification;
  const url = new URL(request.url);
  const requestedEnvironment = resolveMercadoPagoEnvironment({
    queryEnvironment: url.searchParams.get('mp_env'),
    fallbackEnvironment: Deno.env.get('MERCADOPAGO_ENVIRONMENT'),
  });
  const dataId = url.searchParams.get('data.id')
    || url.searchParams.get('id')
    || (notification.data?.id ? String(notification.data.id) : '');
  const notificationType = normalizeMercadoPagoNotificationType({
    queryType: url.searchParams.get('type'),
    queryTopic: url.searchParams.get('topic'),
    bodyType: notification.type,
  });
  const notificationId = notification.id ? String(notification.id) : `${notificationType}:${dataId}`;
  if (isMerchantOrderNotification(notificationType)) {
    console.log(JSON.stringify({
      level: 'info',
      event: 'mercadopago_merchant_order_ignored',
      notification_id: notificationId,
      resource_id: dataId,
    }));
    return json({ ok: true, ignored: 'MERCHANT_ORDER_NON_OPERATIONAL' });
  }
  if (notificationType === 'subscription_preapproval' || notificationType === 'preapproval' || notificationType === 'subscription_authorized_payment') {
    console.log(JSON.stringify({ level: 'info', event: 'mercadopago_legacy_subscription_ignored', notification_type: notificationType, notification_id: notificationId }));
    return json({ ok: true, ignored: 'LEGACY_RECURRING_FLOW' });
  }
  const environmentPolicy = resolveMercadoPagoNotificationEnvironment({
    requestEnvironment: requestedEnvironment,
    liveMode: notification.live_mode,
    simulatorEnabled: Deno.env.get('MERCADOPAGO_SIMULATOR_ENABLED')?.trim().toLowerCase() === 'true',
  });
  if (!environmentPolicy.accepted) {
    console.warn(JSON.stringify({
      level: 'warn',
      event: 'mercadopago_notification_environment_rejected',
      reason: environmentPolicy.reason,
      notification_type: notificationType,
      notification_id: notificationId,
      requested_environment: requestedEnvironment,
    }));
    return json({ ok: true, ignored: environmentPolicy.reason });
  }
  const environment = environmentPolicy.apiEnvironment;
  const integrations: MercadoPagoIntegration[] = integrationsForNotificationType(notificationType);
  const signatureEnvironment = environmentPolicy.signatureEnvironment;
  const integration = await validateSignature(request, dataId, integrations, signatureEnvironment);

  if (!integration) return json({ error: 'INVALID_SIGNATURE' }, 401);

  const path = notificationType === 'payment'
    ? `/v1/payments/${encodeURIComponent(dataId)}`
    : notificationType === 'subscription_authorized_payment'
      ? `/authorized_payments/${encodeURIComponent(dataId)}`
    : notificationType === 'subscription_preapproval' || notificationType === 'preapproval'
      ? `/preapproval/${encodeURIComponent(dataId)}`
      : `/v1/orders/${encodeURIComponent(dataId)}`;
  const resource = await mercadoPagoFetch(path, integration, environment) as MercadoPagoResource;
  if (notificationType === 'payment' && typeof resource.external_reference === 'string') {
    const prepaidIntent = await findPrepaidIntent(resource.external_reference);
    if (prepaidIntent) {
      await persistPrepaidPayment(resource, notificationId, prepaidIntent, environment);
      console.log(JSON.stringify({ level: 'info', event: 'mercadopago_prepaid_payment_recorded', notification_id: notificationId, resource_id: dataId, intent_id: prepaidIntent.id }));
      return json({ ok: true });
    }
  }
  const reference = parseSubscriptionReference(resource.external_reference);
  if (!reference) return json({ ok: true, ignored: 'INVALID_EXTERNAL_REFERENCE' });
  const invalidPayment = validateSubscriptionPayment(resource, reference);
  if (invalidPayment) {
    console.warn(JSON.stringify({
      level: 'warn',
      event: 'mercadopago_payment_rejected_by_contract',
      reason: invalidPayment,
      provider_event_id: notificationId,
    }));
    return json({ ok: true, ignored: invalidPayment });
  }

  if (notificationType === 'payment') {
    await persistPayment(resource, notificationId, reference);
  } else if (notificationType === 'subscription_authorized_payment') {
    await persistAuthorizedPayment(resource, notificationId, reference);
  } else if (notificationType === 'order') {
    for (const payment of resource.transactions?.payments || []) {
      await persistPayment({
        id: payment.id,
        status: payment.status,
        status_detail: payment.status_detail,
        transaction_amount: payment.amount,
        currency_id: resource.currency_id,
        payment_method_id: payment.payment_method?.id,
        payment_type_id: payment.payment_method?.type,
        external_reference: resource.external_reference,
      }, `${notificationId}:${String(payment.id || 'unknown')}`, reference);
    }
  } else if (notificationType === 'subscription_preapproval' || notificationType === 'preapproval') {
    const status = String(resource.status || '').toLowerCase();
    await updateSubscription(reference, {
      estado: status === 'authorized' || status === 'active' ? 'activa'
        : status === 'paused' || status === 'pending' ? 'impaga'
          : status === 'expired' ? 'vencida' : 'cancelada',
      proveedor_suscripcion_id: resource.id ? String(resource.id) : null,
      fecha_fin: resource.auto_recurring?.end_date || null,
    });
  }

  console.log(JSON.stringify({
    level: 'info',
    event: 'mercadopago_webhook_processed',
    notification_type: notificationType,
    notification_id: notificationId,
    resource_id: dataId,
  }));
  return json({ ok: true });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method === 'GET') return json({ status: 'online', service: 'DentoBot Mercado Pago Webhook' });
  if (request.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);

  try {
    return await handleNotification(request);
  } catch (error) {
    void captureSentryException(error, {
      functionName: 'mercadopago-webhook',
      stage: 'notification',
    }).catch(() => undefined);
    console.error(JSON.stringify({
      level: 'error',
      event: 'mercadopago_webhook_failed',
      error: error instanceof Error ? error.message : String(error),
    }));
    return json({ error: 'WEBHOOK_PROCESSING_FAILED' }, 500);
  }
});
