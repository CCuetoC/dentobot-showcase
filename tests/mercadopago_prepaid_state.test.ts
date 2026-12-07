import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { shouldPersistNonApprovedPrepaidState } from '../supabase/functions/_shared/mercadopago-prepaid-state.ts';

Deno.test('permite registrar un estado no aprobado sin payment_id previo', () => {
  assertEquals(shouldPersistNonApprovedPrepaidState({
    intentState: 'pendiente',
    intentPaymentId: null,
    incomingPaymentId: 'payment-1',
  }), true);
});

Deno.test('permite actualizar pendiente con el mismo payment_id', () => {
  assertEquals(shouldPersistNonApprovedPrepaidState({
    intentState: 'pendiente',
    intentPaymentId: 'payment-1',
    incomingPaymentId: 'payment-1',
  }), true);
});

Deno.test('permite registrar otro intento mientras no exista una aprobación', () => {
  assertEquals(shouldPersistNonApprovedPrepaidState({
    intentState: 'pendiente',
    intentPaymentId: 'payment-1',
    incomingPaymentId: 'payment-2',
  }), true);
});

Deno.test('no registra como intento reutilizable una aprobación o reembolso', () => {
  for (const intentState of ['aprobado', 'reembolsado']) {
    assertEquals(shouldPersistNonApprovedPrepaidState({
      intentState,
      intentPaymentId: 'payment-1',
      incomingPaymentId: 'payment-1',
    }), false);
  }
});
