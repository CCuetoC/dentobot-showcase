import { inicioDiaEnLima, inicioYFinMesEnLima } from '../_shared/time.ts';
import { redondearDinero } from '../_shared/money.ts';
import { normalizarTexto } from '../telegram-bot/utils/normalize-text.ts';
import { catalogServiceTenantPath, validarServicioPersonalizado } from '../_shared/custom-catalog.ts';
import {
  buildPrepaidPreferencePayload,
  applyTemporaryProductionTestPrice,
  getPrepaidPlan,
  prepaidCheckoutUrl,
  prepaidExternalReference,
  type PrepaidPlan,
} from '../_shared/prepaid-plans.ts';
import { withMercadoPagoEnvironment } from '../_shared/mercadopago-webhook-url.ts';
import { isMercadoPagoCheckoutEnabled } from '../_shared/mercadopago-checkout.ts';
import { parseCheckoutIdempotencyKey } from '../_shared/checkout-idempotency.ts';
import {
  parseOperationalRateLimitResult,
  type OperationalRateLimitOperation,
} from '../_shared/operational-rate-limit.ts';
import {
  FETCH_TIMEOUTS_MS,
  fetchConTimeout,
} from '../_shared/fetch-timeout.ts';
import {
  commercialAccessAllowed,
  normalizeSubscriptionAccess,
  type SubscriptionAccess,
} from '../_shared/subscription-access.ts';
import {
  canonicalInternalPdfRequest,
  signInternalPdfRequest,
} from '../_shared/internal-request-auth.ts';
import {
  encodeReportCursor,
  parseReportCursor,
  type ReportCursor,
} from './report-pagination.ts';
import { captureSentryException } from '../_shared/observability.ts';

const configuredMiniAppOrigin = (): string => {
  const fallback = 'https://miniapp.example.com';
  const configured = Deno.env.get('MINI_APP_URL')?.trim();
  if (!configured) return fallback;
  try {
    return new URL(configured).origin;
  } catch {
    return fallback;
  }
};

const corsHeaders = {
  'Access-Control-Allow-Origin': configuredMiniAppOrigin(),
  'Access-Control-Allow-Headers': 'content-type, x-telegram-init-data, x-panel-token, x-idempotency-key',
  'Access-Control-Allow-Methods': 'GET, PATCH, POST, OPTIONS',
};

// Telegram puede reutilizar la instancia de un Web App al abrirlo desde el
// menú del chat. La firma sigue siendo verificable, pero `auth_date` puede no
// ser del mismo minuto. Mantenemos una ventana limitada de 24 horas para no
// convertir la validación en una sesión permanente.
const TELEGRAM_INIT_DATA_MAX_AGE_SECONDS = 24 * 60 * 60;

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, ...extraHeaders, 'Content-Type': 'application/json' },
  });
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

async function sign(key: BufferSource, message: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(message));
}

function sameValue(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

async function telegramUserId(initData: string): Promise<number | null> {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  if (!hash || !Number.isInteger(authDate) || Math.abs(Date.now() / 1000 - authDate) > TELEGRAM_INIT_DATA_MAX_AGE_SECONDS) return null;
  params.delete('hash');
  const checkString = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = await sign(new TextEncoder().encode('WebAppData'), token);
  if (!sameValue(toHex(await sign(secret, checkString)), hash)) return null;
  const user = JSON.parse(params.get('user') || '{}') as { id?: number };
  return Number.isInteger(user.id) ? user.id! : null;
}

async function panelTokenUserId(token: string): Promise<number | null> {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken || !token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const idTelegram = Number(parts[0]);
  const expiresAt = Number(parts[1]);
  const signature = parts[2];
  if (!Number.isInteger(idTelegram) || !Number.isInteger(expiresAt) || expiresAt < Date.now() / 1000) return null;
  const secret = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`DentoBotPanel:${botToken}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expected = toHex(await crypto.subtle.sign('HMAC', secret, new TextEncoder().encode(`${idTelegram}.${expiresAt}`)));
  return sameValue(expected, signature) ? idTelegram : null;
}

async function supabase(path: string, init: RequestInit = {}): Promise<Response> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Supabase secrets are not configured');
  return fetchConTimeout(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  }, FETCH_TIMEOUTS_MS.supabase, 'SUPABASE_REST_TIMEOUT');
}

async function storage(path: string, init: RequestInit = {}): Promise<Response> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('Supabase secrets are not configured');
  return fetchConTimeout(`${url}/storage/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(init.headers || {}),
    },
  }, FETCH_TIMEOUTS_MS.storage, 'SUPABASE_STORAGE_TIMEOUT');
}

async function obtenerAccesoSuscripcion(dentistId: string): Promise<SubscriptionAccess> {
  try {
    const response = await supabase('rpc/obtener_acceso_suscripcion', {
      method: 'POST',
      body: JSON.stringify({ p_dentista_id: dentistId }),
    });
    if (!response.ok) return normalizeSubscriptionAccess(null);
    return normalizeSubscriptionAccess(await response.json());
  } catch {
    return normalizeSubscriptionAccess(null);
  }
}

async function consumirLimiteOperacion(
  dentistId: string,
  operation: OperationalRateLimitOperation,
) {
  const response = await supabase('rpc/consumir_limite_operacion', {
    method: 'POST',
    body: JSON.stringify({ p_dentista_id: dentistId, p_operacion: operation }),
  });
  if (!response.ok) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'operational_rate_limit_failed',
      operation,
      status: response.status,
    }));
    throw new Error('OPERATION_RATE_LIMIT_UNAVAILABLE');
  }
  return parseOperationalRateLimitResult(await response.json());
}

function operationalRateLimitResponse(reason: string | null): Response {
  const daily = reason === 'daily_limit';
  return json({
    error: daily
      ? 'Alcanzaste el límite diario de esta operación. Inténtalo mañana.'
      : 'Alcanzaste el límite temporal de esta operación. Espera unos minutos e inténtalo nuevamente.',
    code: 'operational_rate_limit',
    reason: daily ? 'daily_limit' : 'window_limit',
  }, 429, { 'Retry-After': daily ? '3600' : '60' });
}

function commercialAccessDenied(access: SubscriptionAccess): Response {
  if (access.motivo === 'error_acceso') {
    return json({
      error: 'No se pudo comprobar tu acceso comercial. Inténtalo nuevamente.',
      code: 'error_access',
    }, 503);
  }
  return json({
    error: 'Activa un plan para modificar el catálogo y emitir nuevos documentos.',
    code: 'commercial_access_required',
    access,
  }, 403);
}

type MercadoPagoEnvironment = 'test' | 'production';

function mercadoPagoEnvironment(): MercadoPagoEnvironment {
  return Deno.env.get('MERCADOPAGO_ENVIRONMENT')?.trim().toLowerCase() === 'production'
    ? 'production'
    : 'test';
}

function mercadoPagoSecret(
  name: 'ACCESS_TOKEN' | 'PUBLIC_KEY',
  integration: 'orders' | 'checkout_pro' | 'subscriptions' = 'orders',
): string | null {
  const suffix = mercadoPagoEnvironment() === 'production' ? 'PROD' : 'TEST';
  const prefix = integration === 'subscriptions'
    ? 'MERCADOPAGO_SUBSCRIPTIONS_'
    : integration === 'checkout_pro'
      ? 'MERCADOPAGO_CHECKOUT_PRO_'
      : 'MERCADOPAGO_';
  return Deno.env.get(`${prefix}${name}_${suffix}`)?.trim() || null;
}

function mercadoPagoWebhookUrl(environment: MercadoPagoEnvironment): string {
  const configured = Deno.env.get('MERCADOPAGO_WEBHOOK_URL')?.trim()
    || `${Deno.env.get('SUPABASE_URL')}/functions/v1/mercadopago-webhook`;
  return withMercadoPagoEnvironment(configured, environment);
}

class MercadoPagoOrderError extends Error {
  constructor(public readonly providerCode: string) {
    super('MERCADOPAGO_ORDER_FAILED');
  }
}

class CheckoutIdempotencyConflictError extends Error {
  constructor() {
    super('CHECKOUT_IDEMPOTENCY_KEY_REUSED');
  }
}

function mercadoPagoDiagnosticCode(payload: Record<string, unknown>, status: number): string {
  const candidates: Record<string, unknown>[] = [payload];
  for (const key of ['error', 'details', 'errors', 'cause']) {
    const value = payload[key];
    if (Array.isArray(value)) {
      candidates.push(...value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object'));
    } else if (value && typeof value === 'object') {
      candidates.push(value as Record<string, unknown>);
    }
  }
  for (const candidate of candidates) {
    const code = [candidate.code, candidate.error]
      .find((value): value is string => typeof value === 'string' && value.trim().length > 0);
    const detail = Array.isArray(candidate.details)
      ? candidate.details.find((value): value is string => typeof value === 'string' && value.trim().length > 0)
      : null;
    if (code && detail) return `${code.trim()}: ${detail.trim()}`.slice(0, 240);
  }
  const diagnostic = candidates
    .flatMap((item) => [
      item.code,
      item.error,
      item.message,
      item.description,
      ...(Array.isArray(item.details) ? item.details : []),
    ])
    .find((value): value is string => typeof value === 'string' && value.trim().length > 0);
  if (diagnostic) return diagnostic.trim().slice(0, 160);
  return `http_${status}`;
}

function temporaryProductionTestPrice(plan: PrepaidPlan, dentistId: string): PrepaidPlan {
  const expiresAtRaw = Deno.env.get('MERCADOPAGO_PRODUCTION_TEST_EXPIRES_AT')?.trim() || '';
  const expiresAtMs = /^\d+$/.test(expiresAtRaw) ? Number(expiresAtRaw) : Date.parse(expiresAtRaw);
  return applyTemporaryProductionTestPrice(plan, dentistId, {
    enabled: Deno.env.get('MERCADOPAGO_PRODUCTION_TEST_ENABLED')?.trim().toLowerCase() === 'true',
    environment: mercadoPagoEnvironment(),
    tenantId: Deno.env.get('MERCADOPAGO_PRODUCTION_TEST_TENANT_ID'),
    amountPen: Number(Deno.env.get('MERCADOPAGO_PRODUCTION_TEST_PRICE_PEN')),
    expiresAtMs,
  });
}

function configuredPrepaidPlan(planId: unknown, dentistId?: string): PrepaidPlan | null {
  const plan = getPrepaidPlan(planId);
  if (!plan) return null;
  const envNames: Record<string, string> = {
    pass_1m: 'MERCADOPAGO_PASS_1M_PRICE_PEN',
    pass_3m: 'MERCADOPAGO_PASS_3M_PRICE_PEN',
    pass_6m: 'MERCADOPAGO_PASS_6M_PRICE_PEN',
    pass_1y: 'MERCADOPAGO_PASS_1Y_PRICE_PEN',
  };
  const configured = Number(Deno.env.get(envNames[plan.id]));
  const configuredPlan = Number.isFinite(configured) && configured > 0
    ? { ...plan, amountPen: redondearDinero(configured) }
    : plan;
  return dentistId ? temporaryProductionTestPrice(configuredPlan, dentistId) : configuredPlan;
}

/**
 * Historical read kept for compatibility with older callers; checkout uses
 * currentSubscriptionIdForCheckout so expired subscriptions can renew.
 */
async function currentSubscriptionId(dentistId: string): Promise<string> {
  const response = await supabase(
    `suscripciones?select=id&dentista_id=eq.${dentistId}&estado=in.(trial,activa,impaga,exenta)&order=created_at.desc&limit=1`,
  );
  if (!response.ok) throw new Error('SUBSCRIPTION_LOOKUP_FAILED');
  const rows = await response.json() as Array<{ id?: unknown }>;
  const id = rows[0]?.id;
  if (typeof id !== 'string') throw new Error('SUBSCRIPTION_NOT_FOUND');
  return id;
}

async function currentSubscriptionIdForCheckout(dentistId: string): Promise<string> {
  const response = await supabase(
    `suscripciones?select=id&dentista_id=eq.${dentistId}&estado=in.(trial,activa,impaga,vencida,cancelada,exenta)&order=created_at.desc&limit=1`,
  );
  if (!response.ok) throw new Error('SUBSCRIPTION_LOOKUP_FAILED');
  const rows = await response.json() as Array<{ id?: unknown }>;
  const id = rows[0]?.id;
  if (typeof id !== 'string') throw new Error('SUBSCRIPTION_NOT_FOUND');
  return id;
}

interface CheckoutIntentRecord {
  id: string;
  plan_id: string;
  external_reference: string;
  preference_id?: string | null;
}

async function findCheckoutIntent(
  dentistId: string,
  idempotencyKey: string,
): Promise<CheckoutIntentRecord | null> {
  const response = await supabase(
    `mercadopago_payment_intents?dentista_id=eq.${encodeURIComponent(dentistId)}&checkout_idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=id,plan_id,external_reference,preference_id&limit=1`,
  );
  if (!response.ok) throw new Error('PAYMENT_INTENT_LOOKUP_FAILED');
  const rows = await response.json() as Array<Partial<CheckoutIntentRecord>>;
  const row = rows[0];
  return typeof row?.id === 'string'
    && typeof row.plan_id === 'string'
    && typeof row.external_reference === 'string'
    ? row as CheckoutIntentRecord
    : null;
}

function mercadoPagoCheckoutDisabled(): Response {
  return json({
    error: 'El checkout está temporalmente pausado. Inténtalo nuevamente más tarde.',
    code: 'checkout_temporarily_disabled',
  }, 503);
}

async function createMercadoPagoPreference(input: {
  dentistId: string;
  planId: unknown;
  idempotencyKey: string | null;
}): Promise<{ init_point: string; preference_id: string }> {
  const accessToken = mercadoPagoSecret('ACCESS_TOKEN', 'checkout_pro');
  if (!accessToken) throw new Error('Mercado Pago Checkout Pro no está configurado.');
  const plan = configuredPrepaidPlan(input.planId, input.dentistId);
  if (!plan) throw new Error('PREPAID_PLAN_INVALID');
  let intent: CheckoutIntentRecord | null = input.idempotencyKey
    ? await findCheckoutIntent(input.dentistId, input.idempotencyKey)
    : null;

  if (intent && intent.plan_id !== plan.id) throw new CheckoutIdempotencyConflictError();

  if (!intent) {
    const subscriptionId = await currentSubscriptionIdForCheckout(input.dentistId);
    const externalReference = prepaidExternalReference(crypto.randomUUID());
    const intentResponse = await supabase('mercadopago_payment_intents', {
      method: 'POST',
      headers: {
        Prefer: input.idempotencyKey
          ? 'resolution=ignore-duplicates,return=representation'
          : 'return=representation',
      },
      body: JSON.stringify({
        dentista_id: input.dentistId,
        suscripcion_id: subscriptionId,
        plan_id: plan.id,
        dias_pase: plan.days,
        monto: plan.amountPen,
        moneda: 'PEN',
        external_reference: externalReference,
        ...(input.idempotencyKey ? { checkout_idempotency_key: input.idempotencyKey } : {}),
        metadata: {
          checkout_idempotency_key_source: input.idempotencyKey ? 'client' : 'legacy_missing_key',
        },
      }),
    });
    if (!intentResponse.ok) throw new Error('PAYMENT_INTENT_CREATE_FAILED');
    const intents = await intentResponse.json() as Array<Partial<CheckoutIntentRecord>>;
    const created = intents[0];
    if (typeof created?.id === 'string' && typeof created.external_reference === 'string' && typeof created.plan_id === 'string') {
      intent = created as CheckoutIntentRecord;
    } else if (input.idempotencyKey) {
      // Another request may have won the unique tenant/key race. Reuse its
      // intent instead of creating a second provider preference.
      intent = await findCheckoutIntent(input.dentistId, input.idempotencyKey);
      if (intent && intent.plan_id !== plan.id) throw new CheckoutIdempotencyConflictError();
    }
  }

  if (!intent) throw new Error('PAYMENT_INTENT_CREATE_FAILED');
  const intentId = intent.id;
  const externalReference = intent.external_reference;

  const response = await fetchConTimeout('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      'X-Idempotency-Key': intentId,
    },
    body: JSON.stringify(buildPrepaidPreferencePayload({
      plan,
      externalReference,
      intentId,
      webhookUrl: mercadoPagoWebhookUrl(mercadoPagoEnvironment()),
      backUrl: Deno.env.get('MERCADOPAGO_BACK_URL')?.trim() || 'https://miniapp.example.com',
    })),
  }, FETCH_TIMEOUTS_MS.mercadoPago, 'MERCADOPAGO_API_TIMEOUT');
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  const checkoutUrl = prepaidCheckoutUrl({
    environment: mercadoPagoEnvironment(),
    initPoint: payload.init_point,
    sandboxInitPoint: payload.sandbox_init_point,
  });
  if (!response.ok || !checkoutUrl || typeof payload.id !== 'string') {
    console.error(JSON.stringify({ level: 'error', event: 'mercadopago_preference_failed', status: response.status, provider_code: mercadoPagoDiagnosticCode(payload, response.status) }));
    throw new MercadoPagoOrderError(mercadoPagoDiagnosticCode(payload, response.status));
  }
  const updateResponse = await supabase(`mercadopago_payment_intents?id=eq.${intentId}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ preference_id: payload.id }),
  });
  if (!updateResponse.ok) throw new Error('PAYMENT_INTENT_UPDATE_FAILED');
  return { init_point: checkoutUrl, preference_id: payload.id };
}

async function obtenerUrlLogoFirmada(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const storagePath = path.split('/').map(encodeURIComponent).join('/');
  const response = await storage(`object/sign/dentist-logos/${storagePath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 3600 }),
  });
  if (!response.ok) return null;
  const result = await response.json() as { signedURL?: string };
  if (!result.signedURL) return null;
  if (result.signedURL.startsWith('http')) return result.signedURL;
  return `${Deno.env.get('SUPABASE_URL')}/storage/v1${result.signedURL.startsWith('/storage/v1') ? result.signedURL.slice('/storage/v1'.length) : result.signedURL}`;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  try {
    const idTelegram = await telegramUserId(request.headers.get('x-telegram-init-data') || '')
      || await panelTokenUserId(request.headers.get('x-panel-token') || '');
    if (!idTelegram) return json({ error: 'Sesión de Telegram inválida o expirada.' }, 401);
    const dentistResponse = await supabase(`dentistas?select=id,moneda&id_telegram=eq.${idTelegram}&limit=1`);
    if (!dentistResponse.ok) return json({ error: 'No se pudo validar el dentista.' }, 502);
    const dentists = await dentistResponse.json() as Array<{ id: string; moneda?: string }>;
    if (!dentists[0]) return json({ error: 'Usa /start antes de abrir el panel.' }, 403);
    const quotationPdfMatch = new URL(request.url).pathname.match(/\/cotizaciones\/([0-9a-f-]{36})\/pdf$/i);
    if (request.method === 'POST' && quotationPdfMatch) {
      const access = await obtenerAccesoSuscripcion(dentists[0].id);
      if (!commercialAccessAllowed(access)) return commercialAccessDenied(access);
      const limit = await consumirLimiteOperacion(dentists[0].id, 'quotation_pdf');
      if (!limit.allowed) return operationalRateLimitResponse(limit.reason);
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      const internalSecret = Deno.env.get('DENTOBOT_INTERNAL_HMAC_SECRET')?.trim();
      if (!supabaseUrl || !internalSecret) return json({ error: 'Servicio no configurado.' }, 503);
      const internalRequest = {
        action: 'send_quotation_pdf' as const,
        tracker_id: quotationPdfMatch[1].toLowerCase(),
        tenant_id: dentists[0].id.toLowerCase(),
        telegram_user_id: idTelegram,
      };
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = await signInternalPdfRequest(internalSecret, timestamp, internalRequest);
      const pdfResponse = await fetchConTimeout(`${supabaseUrl}/functions/v1/telegram-bot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dentobot-internal-timestamp': String(timestamp),
          'x-dentobot-internal-signature': signature,
        },
        body: canonicalInternalPdfRequest(internalRequest),
      }, FETCH_TIMEOUTS_MS.internalFunction, 'TELEGRAM_BOT_FUNCTION_TIMEOUT');
      if (!pdfResponse.ok) return json({ error: 'No se pudo generar o enviar el PDF al chat.' }, 502);
      return json({ sent: true, message: 'PDF enviado al chat de Telegram.' });
    }
    if (request.method === 'POST' && new URL(request.url).pathname.endsWith('/checkout/create-preference')) {
      const body = await request.json() as Record<string, unknown>;
      if (typeof body.plan_id !== 'string') return json({ error: 'Selecciona un pase válido.' }, 400);
      if (!isMercadoPagoCheckoutEnabled(Deno.env.get('MERCADOPAGO_CHECKOUT_ENABLED'))) return mercadoPagoCheckoutDisabled();
      const limit = await consumirLimiteOperacion(dentists[0].id, 'checkout_preference');
      if (!limit.allowed) return operationalRateLimitResponse(limit.reason);
      const idempotencyKey = parseCheckoutIdempotencyKey(request.headers.get('x-idempotency-key'));
      if (!idempotencyKey.valid) return json({ error: 'La clave de reintento del pago no es válida.' }, 400);
      try {
        const preference = await createMercadoPagoPreference({
          dentistId: dentists[0].id,
          planId: body.plan_id,
          idempotencyKey: idempotencyKey.key,
        });
        return json({ init_point: preference.init_point, preference_id: preference.preference_id });
      } catch (error) {
        if (error instanceof Error && error.message === 'PREPAID_PLAN_INVALID') return json({ error: 'El pase seleccionado no existe.' }, 400);
        if (error instanceof CheckoutIdempotencyConflictError) return json({ error: 'Esta clave ya está asociada a otro plan. Selecciona el plan nuevamente e inténtalo otra vez.' }, 409);
        if (error instanceof MercadoPagoOrderError) return json({ error: 'Mercado Pago no pudo crear el pago.', technicalCode: error.providerCode }, 502);
        throw error;
      }
    }
    if (request.method === 'POST' && (
      new URL(request.url).pathname.endsWith('/checkout/orders')
      || new URL(request.url).pathname.endsWith('/checkout/subscriptions')
      || new URL(request.url).pathname.endsWith('/checkout/checkout-pro')
    )) {
      return json({ error: 'El flujo recurrente está desactivado. Usa un pase prepago con Checkout Pro.' }, 410);
    }
    if (request.method === 'GET') {
      if (new URL(request.url).pathname.endsWith('/pagos/configuracion')) {
        const access = await obtenerAccesoSuscripcion(dentists[0].id);
        const planIds = ['pass_1m', 'pass_3m', 'pass_6m', 'pass_1y'];
        const plans = Object.fromEntries(planIds.map((planId) => {
          const plan = configuredPrepaidPlan(planId, dentists[0].id);
          return [planId, plan ? {
            amountPen: plan.amountPen,
            days: plan.days,
            label: plan.days === 30 ? 'Mensual' : plan.days === 90 ? 'Trimestral' : plan.days === 180 ? 'Semestral' : 'Anual',
          } : null];
        }));
        return json({
          provider: 'mercado_pago',
          environment: mercadoPagoEnvironment(),
          publicKey: mercadoPagoSecret('PUBLIC_KEY', 'checkout_pro'),
          plans,
          access,
        });
      }
      if (new URL(request.url).pathname.endsWith('/perfil')) {
        const profileResponse = await supabase(`dentistas?select=id,nombre,clinica,telefono_display,telefono,direccion,ciudad,distrito,moneda,paleta_color,logo_storage_path&id=eq.${dentists[0].id}&limit=1`);
        if (!profileResponse.ok) return json({ error: 'No se pudo cargar el perfil.' }, 502);
        const profile = (await profileResponse.json())[0] || null;
        return json({ profile: profile ? { ...profile, logo_url: await obtenerUrlLogoFirmada(profile.logo_storage_path) } : null });
      }
      if (new URL(request.url).pathname.endsWith('/cotizaciones')) {
        const quoteResponse = await supabase(
          `cotizaciones_tracker?select=id,estado,fecha_creacion,calculo_costos,datos_json&dentista_id=eq.${dentists[0].id}&order=fecha_creacion.desc&limit=50`,
        );
        if (!quoteResponse.ok) return json({ error: 'No se pudo cargar el historial.' }, 502);
        const rows = await quoteResponse.json() as Array<{
          id: string;
          estado: string;
          fecha_creacion: string;
          calculo_costos?: {
            total_neto?: number;
            subtotal_bruto?: number;
            monto_descuento?: number;
            descuento_porcentaje?: number;
            notas?: string | null;
            moneda?: string;
            items?: Array<{
              nombre_servicio?: string;
              cantidad?: number;
              pieza_dental?: string | null;
              precio_unitario_base?: number;
              subtotal_bruto?: number;
              observacion_clinica?: string | null;
            }>;
          } | null;
          datos_json?: { paciente?: string | null } | null;
        }>;
        return json({
          quotations: rows.map((row) => ({
            id: row.id,
            status: row.estado,
            createdAt: row.fecha_creacion,
            patient: row.datos_json?.paciente || 'Paciente no especificado',
            total: Number(row.calculo_costos?.total_neto || 0),
            currency: row.calculo_costos?.moneda || dentists[0].moneda || 'PEN',
            discount: Number(row.calculo_costos?.monto_descuento || 0),
            discountPercentage: Number(row.calculo_costos?.descuento_porcentaje || 0),
            notes: row.calculo_costos?.notas || null,
            items: (row.calculo_costos?.items || []).map((item) => ({
              name: item.nombre_servicio || 'Tratamiento',
              quantity: Number(item.cantidad || 1),
              tooth: item.pieza_dental || null,
              unitPrice: Number(item.precio_unitario_base || 0),
              subtotal: Number(item.subtotal_bruto || 0),
              observation: item.observacion_clinica || null,
            })),
          })),
          currency: dentists[0].moneda || 'PEN',
        });
      }
      if (new URL(request.url).pathname.endsWith('/reportes')) {
        const url = new URL(request.url);
        const { desde: defaultFrom, hasta: defaultTo } = inicioYFinMesEnLima(new Date());
        const requestedFrom = url.searchParams.get('from');
        const requestedTo = url.searchParams.get('to');
        const isDateOnly = (value: string | null): boolean => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
        const desde = isDateOnly(requestedFrom) ? inicioDiaEnLima(requestedFrom!) : defaultFrom;
        const requestedToDate = isDateOnly(requestedTo) ? inicioDiaEnLima(requestedTo!) : null;
        const hasta = requestedToDate ? new Date(requestedToDate.getTime() + 24 * 60 * 60 * 1000) : defaultTo;
        if (!Number.isFinite(desde.getTime()) || !Number.isFinite(hasta.getTime()) || hasta <= desde) {
          return json({ error: 'Rango de fechas inválido.' }, 400);
        }
        const cursorValue = url.searchParams.get('cursor');
        const cursor = parseReportCursor(cursorValue);
        if (cursorValue && !cursor) return json({ error: 'Cursor de reporte inválido.' }, 400);
        const previousDuration = hasta.getTime() - desde.getTime();
        const previousDesde = new Date(desde.getTime() - previousDuration);
        const loadRows = async (
          from: Date,
          to: Date,
          pageCursor: ReportCursor | null = null,
        ) => {
          const query = new URLSearchParams({
            select: 'id,estado,calculo_costos,fecha_creacion',
            dentista_id: `eq.${dentists[0].id}`,
            fecha_creacion: `gte.${from.toISOString()}`,
            order: 'fecha_creacion.desc,id.desc',
            limit: '501',
          });
          query.append('fecha_creacion', `lt.${to.toISOString()}`);
          if (pageCursor) {
            query.set(
              'or',
              `(fecha_creacion.lt.${pageCursor.fechaCreacion},and(fecha_creacion.eq.${pageCursor.fechaCreacion},id.lt.${pageCursor.id}))`,
            );
          }
          const response = await supabase(`cotizaciones_tracker?${query.toString()}`);
          if (!response.ok) throw new Error('REPORT_QUERY_FAILED');
          const fetched = await response.json() as Array<{
            id: string;
            estado: string;
            calculo_costos?: { total_neto?: number; items?: unknown[] } | null;
            fecha_creacion: string;
          }>;
          const hasMore = fetched.length > 500;
          return {
            rows: hasMore ? fetched.slice(0, 500) : fetched,
            hasMore,
            nextCursor: hasMore ? encodeReportCursor({
              fechaCreacion: fetched[499].fecha_creacion,
              id: fetched[499].id,
            }) : null,
          };
        };
        let currentPage: Awaited<ReturnType<typeof loadRows>>;
        let previousPage: Awaited<ReturnType<typeof loadRows>>;
        try {
          [currentPage, previousPage] = await Promise.all([
            loadRows(desde, hasta, cursor),
            loadRows(previousDesde, desde),
          ]);
        } catch {
          return json({ error: 'No se pudo cargar el reporte.' }, 502);
        }
        const rows = currentPage.rows;
        const previousRows = previousPage.rows;
        const summarize = (reportRows: typeof rows) => {
          const emitted = reportRows.filter((row) => row.estado === 'confirmado');
          const pending = reportRows.filter((row) => row.estado === 'pendiente' || row.estado === 'corrigiendo');
          const discarded = reportRows.filter((row) => row.estado === 'cancelado');
          const quotedTotal = reportRows.reduce((sum, row) => sum + Number(row.calculo_costos?.total_neto || 0), 0);
          const emittedTotal = emitted.reduce((sum, row) => sum + Number(row.calculo_costos?.total_neto || 0), 0);
          return {
            total: reportRows.length,
            emitted: emitted.length,
            pending: pending.length,
            discarded: discarded.length,
            quotedTotal,
            quoteAverage: reportRows.length ? quotedTotal / reportRows.length : 0,
            emittedTotal,
            emittedAverage: emitted.length ? emittedTotal / emitted.length : 0,
          };
        };
        const summary = summarize(rows);
        const previousSummary = summarize(previousRows);
        const serviceCounts = new Map<string, number>();
        rows.forEach((row) => {
          const items = Array.isArray(row.calculo_costos?.items) ? row.calculo_costos.items : [];
          items.forEach((item) => {
            if (typeof item !== 'object' || item === null || !('nombre_servicio' in item)) return;
            const name = String((item as { nombre_servicio?: unknown }).nombre_servicio || '').trim();
            if (name) serviceCounts.set(name, (serviceCounts.get(name) || 0) + 1);
          });
        });
        const topServices = [...serviceCounts.entries()]
          .sort((left, right) => right[1] - left[1])
          .slice(0, 5)
          .map(([name, count]) => ({ name, count }));
        return json({
          period: { from: desde.toISOString().slice(0, 10), to: hasta.toISOString().slice(0, 10) },
          previousPeriod: { from: previousDesde.toISOString().slice(0, 10), to: desde.toISOString().slice(0, 10) },
          currency: dentists[0].moneda || 'PEN',
          summary,
          previousSummary,
          topServices,
          has_more: currentPage.hasMore,
          next_cursor: currentPage.nextCursor,
        });
      }
      const catalogResponse = await supabase(`catalogo_servicios?select=id,codigo,nombre_servicio,descripcion_comercial,categoria,precio_venta_base,origen_catalogo&dentista_id=eq.${dentists[0].id}&activo=eq.true&order=categoria.asc,nombre_servicio.asc`);
      if (!catalogResponse.ok) return json({ error: 'No se pudo cargar el catálogo.' }, 502);
      return json({
        dentist: dentists[0],
        services: await catalogResponse.json(),
        access: await obtenerAccesoSuscripcion(dentists[0].id),
      });
    }

    if (request.method === 'PATCH' && new URL(request.url).pathname.endsWith('/perfil')) {
      const body = await request.json() as Record<string, unknown>;
      const updates: Record<string, string> = {};
      for (const field of ['clinica', 'telefono_display', 'direccion', 'ciudad', 'distrito']) {
        if (typeof body[field] === 'string' && body[field].trim().length <= 160) updates[field] = body[field].trim();
      }
      if (typeof body.moneda === 'string' && ['PEN', 'USD', 'EUR'].includes(body.moneda.toUpperCase())) {
        updates.moneda = body.moneda.toUpperCase();
      }
      if (typeof body.paleta_color === 'string' && ['verde-esmeralda', 'azul-profesional', 'azul-marino', 'terracota'].includes(body.paleta_color)) {
        updates.paleta_color = body.paleta_color;
      }
      if (Object.keys(updates).length === 0) return json({ error: 'No hay cambios válidos para guardar.' }, 400);
      const profileResponse = await supabase(`dentistas?id=eq.${dentists[0].id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(updates),
      });
      if (!profileResponse.ok) return json({ error: 'No se pudo guardar el perfil.' }, 502);
      return json({ profile: (await profileResponse.json())[0] || null });
    }

    if (request.method === 'POST' && new URL(request.url).pathname.endsWith('/logo')) {
      const form = await request.formData();
      const file = form.get('logo');
      if (!(file instanceof File)) return json({ error: 'Selecciona un archivo de imagen.' }, 400);
      const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
      if (!allowedTypes.has(file.type)) return json({ error: 'El logo debe estar en JPG, PNG o WebP.' }, 400);
      if (file.size <= 0 || file.size > 131072) return json({ error: 'El logo comprimido no puede superar 128 KB.' }, 400);
      const path = `${dentists[0].id}/logo`;
      const uploadResponse = await storage(`object/dentist-logos/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': file.type,
          'Cache-Control': '3600',
          'x-upsert': 'true',
        },
        body: await file.arrayBuffer(),
      });
      if (!uploadResponse.ok) {
        console.error(JSON.stringify({ level: 'error', event: 'logo_upload_failed', status: uploadResponse.status }));
        return json({ error: 'No se pudo guardar el logo.' }, 502);
      }
      const profileResponse = await supabase(`dentistas?id=eq.${dentists[0].id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ logo_storage_path: path }),
      });
      if (!profileResponse.ok) return json({ error: 'El logo se subió, pero no se pudo asociar al perfil.' }, 502);
      return json({ logo_storage_path: path });
    }

    if (request.method === 'POST' && new URL(request.url).pathname.endsWith('/catalogo')) {
      const access = await obtenerAccesoSuscripcion(dentists[0].id);
      if (!commercialAccessAllowed(access)) return commercialAccessDenied(access);
      const limit = await consumirLimiteOperacion(dentists[0].id, 'custom_catalog_write');
      if (!limit.allowed) return operationalRateLimitResponse(limit.reason);
      const body = await request.json() as Record<string, unknown>;
      const name = typeof body.nombre_servicio === 'string' ? body.nombre_servicio.trim() : '';
      const category = typeof body.categoria === 'string' ? body.categoria.trim() : '';
      const description = typeof body.descripcion_comercial === 'string' ? body.descripcion_comercial.trim() : '';
      const price = typeof body.precio === 'number' ? body.precio : Number(body.precio);
      const validationError = validarServicioPersonalizado({ name, category, price, description });
      if (validationError) return json({ error: validationError }, 400);
      const response = await supabase('rpc/crear_servicio_catalogo_tenant', {
        method: 'POST',
        body: JSON.stringify({
          p_dentista_id: dentists[0].id,
          p_nombre_servicio: name,
          p_categoria: category,
          p_precio_venta_base: redondearDinero(price),
          p_descripcion_comercial: description,
          p_nombre_normalizado: normalizarTexto(name),
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        if (detail.includes('CATALOG_SERVICE_DUPLICATE')) return json({ error: 'Ya existe un procedimiento con ese nombre en tu catálogo.' }, 409);
        if (detail.includes('CATEGORY_NOT_FOUND')) return json({ error: 'Selecciona una categoría existente.' }, 400);
        console.error(JSON.stringify({ level: 'error', event: 'catalog_service_create_failed', status: response.status }));
        return json({ error: 'No se pudo crear el procedimiento.' }, 502);
      }
      return json({ service: (await response.json())[0] || null }, 201);
    }

    const match = new URL(request.url).pathname.match(/\/catalogo\/([^/]+)\/precio$/);
    if (request.method === 'PATCH' && match && /^[0-9a-f-]{36}$/i.test(match[1])) {
      const access = await obtenerAccesoSuscripcion(dentists[0].id);
      if (!commercialAccessAllowed(access)) return commercialAccessDenied(access);
      const limit = await consumirLimiteOperacion(dentists[0].id, 'custom_catalog_write');
      if (!limit.allowed) return operationalRateLimitResponse(limit.reason);
      const body = await request.json() as { price?: unknown };
      const price = typeof body.price === 'number' ? body.price : Number(body.price);
      if (!Number.isFinite(price) || price <= 0 || price > 100000) {
        return json({ error: 'El precio debe estar entre 0.01 y 100,000.' }, 400);
      }
      const tenantPath = catalogServiceTenantPath(match[1], dentists[0].id);
      const updateResponse = await supabase(tenantPath);
      if (!updateResponse.ok || (await updateResponse.json()).length === 0) {
        return json({ error: 'Servicio no encontrado en tu lista de precios.' }, 404);
      }
      const response = await supabase(tenantPath, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ precio_venta_base: redondearDinero(price) }),
      });
      if (!response.ok) return json({ error: 'No se pudo actualizar el precio.' }, 502);
      const updated = await response.json() as unknown[];
      return json({ service: updated[0] });
    }
    const editMatch = new URL(request.url).pathname.match(/\/catalogo\/([^/]+)$/);
    if (request.method === 'PATCH' && editMatch && /^[0-9a-f-]{36}$/i.test(editMatch[1])) {
      const access = await obtenerAccesoSuscripcion(dentists[0].id);
      if (!commercialAccessAllowed(access)) return commercialAccessDenied(access);
      const limit = await consumirLimiteOperacion(dentists[0].id, 'custom_catalog_write');
      if (!limit.allowed) return operationalRateLimitResponse(limit.reason);
      const body = await request.json() as Record<string, unknown>;
      const name = typeof body.nombre_servicio === 'string' ? body.nombre_servicio.trim() : '';
      const category = typeof body.categoria === 'string' ? body.categoria.trim() : '';
      const description = typeof body.descripcion_comercial === 'string' ? body.descripcion_comercial.trim() : '';
      const price = typeof body.precio === 'number' ? body.precio : Number(body.precio);
      const validationError = validarServicioPersonalizado({ name, category, price, description });
      if (validationError) return json({ error: validationError }, 400);
      const response = await supabase('rpc/actualizar_servicio_catalogo_tenant', {
        method: 'POST',
        body: JSON.stringify({
          p_dentista_id: dentists[0].id,
          p_servicio_id: editMatch[1],
          p_nombre_servicio: name,
          p_categoria: category,
          p_precio_venta_base: redondearDinero(price),
          p_descripcion_comercial: description,
          p_nombre_normalizado: normalizarTexto(name),
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        if (detail.includes('CATALOG_SERVICE_DUPLICATE')) return json({ error: 'Ya existe un procedimiento con ese nombre en tu catálogo.' }, 409);
        if (detail.includes('CATALOG_SERVICE_NOT_FOUND')) return json({ error: 'Servicio no encontrado en tu lista de precios.' }, 404);
        if (detail.includes('CATEGORY_NOT_FOUND')) return json({ error: 'Selecciona una categoría existente.' }, 400);
        return json({ error: 'No se pudo actualizar el procedimiento.' }, 502);
      }
      return json({ service: (await response.json())[0] || null });
    }
    return json({ error: 'Ruta no encontrada.' }, 404);
  } catch (error) {
    void captureSentryException(error, {
      functionName: 'mini-app-api',
      stage: 'request',
    }).catch(() => undefined);
    console.error(JSON.stringify({ level: 'error', event: 'mini_app_api_error', error: error instanceof Error ? error.message : String(error) }));
    return json({ error: 'Error interno del panel.' }, 500);
  }
});
