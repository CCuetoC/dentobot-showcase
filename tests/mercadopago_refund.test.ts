import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { prepaidRefundDisposition } from '../supabase/functions/_shared/mercadopago-refund.ts';

Deno.test('reembolso total atribuible puede seguir la revocación', () => {
  assertEquals(prepaidRefundDisposition({
    status: 'refunded',
    chargedAmount: 99,
    refundedAmount: 99,
  }), 'full');
});

Deno.test('reembolso parcial queda en revisión manual', () => {
  assertEquals(prepaidRefundDisposition({
    status: 'approved',
    chargedAmount: 99,
    refundedAmount: 20,
  }), 'review');
});

Deno.test('contracargo o mediación nunca revocan automáticamente', () => {
  assertEquals(prepaidRefundDisposition({ status: 'charged_back' }), 'review');
  assertEquals(prepaidRefundDisposition({ status: 'in_mediation' }), 'review');
});
