import {
  integrationsForNotificationType,
  isMerchantOrderNotification,
  normalizeMercadoPagoNotificationType,
} from '../supabase/functions/_shared/mercadopago-webhook-routing.ts';
import { prepaidPaymentStatus } from '../supabase/functions/_shared/mercadopago-payment-status.ts';
import {
  resolveMercadoPagoEnvironment,
  resolveMercadoPagoNotificationEnvironment,
} from '../supabase/functions/_shared/mercadopago-environment.ts';
import { withMercadoPagoEnvironment } from '../supabase/functions/_shared/mercadopago-webhook-url.ts';
import { isFreshMercadoPagoSignatureTimestamp } from '../supabase/functions/_shared/mercadopago-signature.ts';

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(message);
}

Deno.test('subscription payment tries both checkout and subscription signatures', () => {
  assertEqual(
    integrationsForNotificationType('payment'),
    ['checkout_pro', 'orders', 'subscriptions'],
    'payment must support subscription webhook signatures',
  );
});

Deno.test('subscription lifecycle notifications remain subscription-only', () => {
  assertEqual(
    integrationsForNotificationType('subscription_preapproval'),
    ['subscriptions'],
    'subscription lifecycle notifications must use subscription credentials',
  );
});

Deno.test('order notifications preserve Checkout Pro routing', () => {
  assertEqual(
    integrationsForNotificationType('order'),
    ['checkout_pro', 'orders'],
    'order notifications must preserve existing routing',
  );
});

Deno.test('normaliza merchant_order recibido como topic para tratarlo como no operativo', () => {
  assertEqual(
    normalizeMercadoPagoNotificationType({ queryTopic: 'merchant_order' }),
    'merchant_order',
    'merchant_order topic must be recognized',
  );
  assertEqual(
    normalizeMercadoPagoNotificationType({ queryTopic: 'topic_merchant_order_wh' }),
    'merchant_order',
    'topic_merchant_order_wh must be normalized',
  );
  assertEqual(isMerchantOrderNotification('merchant_order'), true, 'merchant_order must be ignored');
});

Deno.test('prioriza payment firmado sobre topic secundario', () => {
  assertEqual(
    normalizeMercadoPagoNotificationType({ queryType: 'payment', queryTopic: 'merchant_order' }),
    'payment',
    'payment type must remain operational',
  );
  assertEqual(isMerchantOrderNotification('payment'), false, 'payment must not be ignored');
});

Deno.test('normaliza estados de pago prepago sin conceder acceso a estados no aprobados', () => {
  assertEqual(prepaidPaymentStatus('approved'), 'aprobado', 'approved must activate');
  assertEqual(prepaidPaymentStatus('pending'), 'pendiente', 'pending must remain pending');
  assertEqual(prepaidPaymentStatus('rejected'), 'rechazado', 'rejected must not activate');
  assertEqual(prepaidPaymentStatus('cancelled'), 'rechazado', 'cancelled must not activate');
  assertEqual(prepaidPaymentStatus('refunded'), 'reembolsado', 'refunded must not activate');
});

Deno.test('el parámetro mp_env selecciona el entorno solicitado', () => {
  assertEqual(
    resolveMercadoPagoEnvironment({ queryEnvironment: 'test', fallbackEnvironment: 'production' }),
    'test',
    'test query parameter must override production fallback',
  );
  assertEqual(
    resolveMercadoPagoEnvironment({ queryEnvironment: 'production', fallbackEnvironment: 'test' }),
    'production',
    'production query parameter must override test fallback',
  );
});

Deno.test('sin mp_env conserva el entorno configurado como fallback', () => {
  assertEqual(
    resolveMercadoPagoEnvironment({ fallbackEnvironment: 'production' }),
    'production',
    'production fallback must remain supported',
  );
  assertEqual(
    resolveMercadoPagoEnvironment({ queryEnvironment: 'unknown', fallbackEnvironment: 'test' }),
    'test',
    'unknown query parameter must not select production',
  );
});

Deno.test('la notificación separa modo live y simulador sin cruzar credenciales', () => {
  assertEqual(
    resolveMercadoPagoNotificationEnvironment({
      requestEnvironment: 'production',
      liveMode: false,
      simulatorEnabled: true,
    }),
    { accepted: true, apiEnvironment: 'test', signatureEnvironment: 'test' },
    'the simulator must use test credentials even when targeting production URL',
  );
  assertEqual(
    resolveMercadoPagoNotificationEnvironment({
      requestEnvironment: 'production',
      liveMode: true,
      simulatorEnabled: false,
    }),
    { accepted: true, apiEnvironment: 'production', signatureEnvironment: 'production' },
    'live production notifications must use production credentials',
  );
  assertEqual(
    resolveMercadoPagoNotificationEnvironment({
      requestEnvironment: 'production',
      liveMode: false,
      simulatorEnabled: false,
    }).reason,
    'SIMULATOR_DISABLED',
    'simulator notifications must be explicitly enabled',
  );
  assertEqual(
    resolveMercadoPagoNotificationEnvironment({
      requestEnvironment: 'test',
      liveMode: true,
      simulatorEnabled: true,
    }).reason,
    'LIVE_MODE_MUST_USE_PRODUCTION',
    'live notifications must never use test credentials',
  );
  assertEqual(
    resolveMercadoPagoNotificationEnvironment({
      requestEnvironment: 'production',
      liveMode: null,
      simulatorEnabled: false,
    }).reason,
    'LIVE_MODE_REQUIRED',
    'payment notifications must declare their provider mode',
  );
});

Deno.test('la firma de Mercado Pago expira después de cinco minutos', () => {
  assertEqual(isFreshMercadoPagoSignatureTimestamp('1700000000', 1700000000), true, 'current signature must be fresh');
  assertEqual(isFreshMercadoPagoSignatureTimestamp('1700000000', 1700000300), true, 'five-minute boundary must be accepted');
  assertEqual(isFreshMercadoPagoSignatureTimestamp('1700000000', 1700000301), false, 'stale signature must be rejected');
  assertEqual(isFreshMercadoPagoSignatureTimestamp('not-a-timestamp', 1700000000), false, 'invalid timestamp must be rejected');
});

Deno.test('sin live_mode no se acepta una notificación financiera', () => {
  assertEqual(
    resolveMercadoPagoNotificationEnvironment({
      requestEnvironment: 'production',
      liveMode: undefined,
      simulatorEnabled: true,
    }).reason,
    'LIVE_MODE_REQUIRED',
    'provider mode must be explicit',
  );
});

Deno.test('la URL de notificación conserva sus parámetros y fija el entorno', () => {
  assertEqual(
    withMercadoPagoEnvironment('https://example.test/webhook?source=preference', 'production'),
    'https://example.test/webhook?source=preference&mp_env=production',
    'notification URL must include the selected environment',
  );
  assertEqual(
    withMercadoPagoEnvironment('https://example.test/webhook?mp_env=test', 'production'),
    'https://example.test/webhook?mp_env=production',
    'configured environment must be replaced by the server environment',
  );
});
