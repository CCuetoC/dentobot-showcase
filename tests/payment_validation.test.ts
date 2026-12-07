import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { validatePaymentAmount } from '../supabase/functions/_shared/payment-validation.ts';

Deno.test('acepta el monto y la moneda exactos', () => {
  assertEquals(validatePaymentAmount({ amount: 149, currency: 'PEN', expectedAmount: 149, expectedCurrency: 'PEN' }), null);
});

Deno.test('rechaza moneda distinta', () => {
  assertEquals(validatePaymentAmount({ amount: 149, currency: 'USD', expectedAmount: 149, expectedCurrency: 'PEN' }), 'PAYMENT_CURRENCY_MISMATCH');
});

Deno.test('rechaza monto distinto', () => {
  assertEquals(validatePaymentAmount({ amount: 150, currency: 'PEN', expectedAmount: 149, expectedCurrency: 'PEN' }), 'PAYMENT_AMOUNT_MISMATCH');
});
