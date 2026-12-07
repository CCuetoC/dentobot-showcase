import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { parseMetricsRange } from '../supabase/functions/admin-metrics/validation.ts';

Deno.test('usa una ventana predeterminada de 30 días', () => {
  const now = new Date('2026-09-13T12:00:00.000Z');
  const range = parseMetricsRange(new URLSearchParams(), now);
  assertEquals(range, {
    desde: '2026-08-14T12:00:00.000Z',
    hasta: '2026-09-13T12:00:00.000Z',
  });
});

Deno.test('normaliza fechas ISO y rechaza intervalos invertidos', () => {
  const range = parseMetricsRange(new URLSearchParams({
    desde: '2026-09-01T00:00:00-05:00',
    hasta: '2026-09-13T00:00:00-05:00',
  }));
  assertEquals(range.desde, '2026-09-01T05:00:00.000Z');
  assertThrows(
    () => parseMetricsRange(new URLSearchParams({
      desde: '2026-09-13T00:00:00Z',
      hasta: '2026-09-12T00:00:00Z',
    })),
    Error,
    'desde < hasta',
  );
});

Deno.test('limita la ventana a 366 días', () => {
  assertThrows(
    () => parseMetricsRange(new URLSearchParams({
      desde: '2024-01-01T00:00:00Z',
      hasta: '2026-01-01T00:00:00Z',
    })),
    Error,
    '366 días',
  );
});
