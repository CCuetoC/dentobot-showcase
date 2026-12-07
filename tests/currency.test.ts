import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { currencySymbol, formatMoney, redondearDinero } from '../supabase/functions/telegram-bot/utils/currency.ts';

Deno.test('formatea las monedas soportadas', () => {
  assertEquals(currencySymbol('PEN'), 'S/');
  assertEquals(currencySymbol('USD'), '$');
  assertEquals(currencySymbol('EUR'), '€');
  assertEquals(formatMoney(1250.5, 'USD'), '$ 1250.50');
});

Deno.test('mantiene compatibilidad con el valor histórico de PEN', () => {
  assertEquals(formatMoney(95, 'PEN (S/)'), 'S/ 95.00');
});

Deno.test('usa una única regla de redondeo monetario', () => {
  assertEquals(redondearDinero(10.125), 10.13);
  assertEquals(redondearDinero(10.124), 10.12);
});
