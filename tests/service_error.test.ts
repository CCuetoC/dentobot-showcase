import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { mensajeServicioNoEncontrado } from '../supabase/functions/telegram-bot/utils/service-error.ts';

Deno.test('convierte SERVICIO_NO_ENCONTRADO en un mensaje amigable', () => {
  assertEquals(
    mensajeServicioNoEncontrado(new Error('SERVICIO_NO_ENCONTRADO: No se encontró en el catálogo el servicio "Carilla de porcelana".')),
    '⚠️ No encontré el procedimiento "Carilla de porcelana" en tu lista de precios. Revisa el nombre o agrégalo al catálogo.',
  );
});

Deno.test('no expone mensajes técnicos de otros errores', () => {
  assertEquals(mensajeServicioNoEncontrado(new Error('OPENAI_EXTRACTION_INVALID_SCHEMA')), null);
});
