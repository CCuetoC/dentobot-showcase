import { assert, assertFalse } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { debeEditarCotizacion } from '../supabase/functions/telegram-bot/utils/quotation-edit-mode.ts';

Deno.test('solo entra en edición con respuesta válida o modo corrigiendo', () => {
  assert(debeEditarCotizacion({ estado: 'pendiente', tieneCotizacionRespondida: true }));
  assert(debeEditarCotizacion({ estado: 'corrigiendo', tieneCotizacionRespondida: false }));
});

Deno.test('palabras ambiguas no activan edición', () => {
  assertFalse(debeEditarCotizacion({ estado: 'pendiente', tieneCotizacionRespondida: false }));
});
