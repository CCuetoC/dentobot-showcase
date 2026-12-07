import { assertEquals, assertStringIncludes } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { buildClinicalSystemPrompt } from '../supabase/functions/telegram-bot/services/clinical-prompt.ts';
import { normalizarTexto } from '../supabase/functions/telegram-bot/utils/normalize-text.ts';

Deno.test('normaliza acentos, mayúsculas, puntuación y espacios', () => {
  assertEquals(normalizarTexto('  Endodoncía — pieza   Molar  '), 'endodoncia pieza molar');
});

Deno.test('el prompt incluye nombres canónicos dinámicos sin datos monetarios', () => {
  const prompt = buildClinicalSystemPrompt([
    '  Carilla de porcelana  ',
    'Resina 3 superficies',
    'Carilla de porcelana',
  ]);

  assertStringIncludes(prompt, '- Carilla de porcelana');
  assertStringIncludes(prompt, '- Resina 3 superficies');
  assertEquals(prompt.split('- Carilla de porcelana').length - 1, 1);
  assertEquals(prompt.includes('precio_venta_base'), false);
  assertEquals(prompt.includes('costo_insumos_base'), false);
  assertEquals(prompt.includes('margen_ganancia_sugerido'), false);
  assertEquals(prompt.includes('test-secret-marker'), false);
});
