import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { isMercadoPagoCheckoutEnabled } from '../supabase/functions/_shared/mercadopago-checkout.ts';

Deno.test('el checkout permanece habilitado cuando no hay interruptor explícito', () => {
  assertEquals(isMercadoPagoCheckoutEnabled(undefined), true);
  assertEquals(isMercadoPagoCheckoutEnabled('true'), true);
});

Deno.test('false pausa nuevas preferencias sin afectar los webhooks', () => {
  assertEquals(isMercadoPagoCheckoutEnabled('false'), false);
  assertEquals(isMercadoPagoCheckoutEnabled(' FALSE '), false);
});
