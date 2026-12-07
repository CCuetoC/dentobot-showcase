import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  parseInternalPdfRequest,
  signInternalPdfRequest,
  verifyInternalPdfRequest,
} from '../supabase/functions/_shared/internal-request-auth.ts';

const request = {
  action: 'send_quotation_pdf' as const,
  tracker_id: '11111111-1111-4111-8111-111111111111',
  tenant_id: '22222222-2222-4222-8222-222222222222',
  telegram_user_id: 123456789,
};

Deno.test('firma y verifica la solicitud interna canónica', async () => {
  const timestamp = 1_700_000_000;
  const secret = 'internal-hmac-test-secret';
  const signature = await signInternalPdfRequest(secret, timestamp, request);
  const result = await verifyInternalPdfRequest({
    secret,
    timestampHeader: String(timestamp),
    signatureHeader: signature,
    body: { ...request },
    nowSeconds: timestamp,
  });

  assertEquals(result.valid, true);
  assertEquals(result.request, request);
});

Deno.test('rechaza firma modificada, solicitud vieja y propiedades desconocidas', async () => {
  const timestamp = 1_700_000_000;
  const secret = 'internal-hmac-test-secret';
  const signature = await signInternalPdfRequest(secret, timestamp, request);

  const modified = await verifyInternalPdfRequest({
    secret,
    timestampHeader: String(timestamp),
    signatureHeader: signature,
    body: { ...request, tenant_id: '33333333-3333-4333-8333-333333333333' },
    nowSeconds: timestamp,
  });
  assertEquals(modified.valid, false);

  const stale = await verifyInternalPdfRequest({
    secret,
    timestampHeader: String(timestamp),
    signatureHeader: signature,
    body: request,
    nowSeconds: timestamp + 301,
  });
  assertEquals(stale.reason, 'stale_timestamp');

  assertEquals(parseInternalPdfRequest({ ...request, extra: true }), null);
  const legacyShape = await verifyInternalPdfRequest({
    secret,
    timestampHeader: String(timestamp),
    signatureHeader: '0'.repeat(64),
    body: {
      action: request.action,
      tracker_id: request.tracker_id,
      telegram_user_id: request.telegram_user_id,
    },
    nowSeconds: timestamp,
  });
  assertEquals(legacyShape.reason, 'invalid_body');
});
