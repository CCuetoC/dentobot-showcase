import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { mensajeErrorExtraccion } from '../supabase/functions/telegram-bot/utils/clinical-error.ts';

Deno.test('muestra opciones cuando hay entre dos y seis coincidencias', () => {
  const mensaje = mensajeErrorExtraccion(
    new Error('OPENAI_EXTRACTION_INVALID_SCHEMA: items debe contener al menos un tratamiento'),
    'Para Rosa una resina',
    ['Resina de 1 superficie', 'Resina de 2 superficies', 'Resina de 3 superficies'],
  );
  assertStringIncludes(mensaje, 'Elige una');
  assertStringIncludes(mensaje, 'Resina de 1 superficie');
  assertStringIncludes(mensaje, 'envía nuevamente');
});

Deno.test('pide un detalle sin enumerar opciones cuando hay más de seis coincidencias', () => {
  const mensaje = mensajeErrorExtraccion(
    new Error('OPENAI_EXTRACTION_INVALID_SCHEMA: items debe contener al menos un tratamiento'),
    'Para Rosa una cirugía',
    ['Cirugía 1', 'Cirugía 2', 'Cirugía 3', 'Cirugía 4', 'Cirugía 5', 'Cirugía 6', 'Cirugía 7'],
  );
  assertEquals(mensaje, '⚠️ Encontré varias opciones compatibles. Indica el tipo, la zona o la variante del procedimiento y envía nuevamente el mensaje, por texto o audio.');
});

Deno.test('oculta códigos técnicos de errores de extracción', () => {
  const mensaje = mensajeErrorExtraccion(new Error('OPENAI_EXTRACTION_TIMEOUT'), 'Una ortognática para Juan', []);
  assertEquals(mensaje.includes('OPENAI_EXTRACTION_TIMEOUT'), false);
  assertStringIncludes(mensaje, 'No pude interpretar');
});

Deno.test('convierte errores Gemini en un mensaje amigable y muestra opciones ambiguas', () => {
  const timeoutMessage = mensajeErrorExtraccion(
    new Error('GEMINI_EXTRACTION_TIMEOUT'),
    'Una profilaxis',
    [],
  );
  assertStringIncludes(timeoutMessage, 'No pude interpretar');

  const ambiguousMessage = mensajeErrorExtraccion(
    new Error('GEMINI_EXTRACTION_INVALID_SCHEMA: items debe contener al menos un tratamiento'),
    'Una resina',
    ['Resina de 1 superficie', 'Resina de 2 superficies'],
  );
  assertStringIncludes(ambiguousMessage, 'Elige una');
});
