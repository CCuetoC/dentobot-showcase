import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { inicioDiaEnLima, inicioYFinMesEnLima } from '../supabase/functions/_shared/time.ts';

Deno.test('calcula el mes calendario de Lima aunque el instante ya sea UTC del mes siguiente', () => {
  const { desde, hasta } = inicioYFinMesEnLima(new Date('2026-09-01T04:30:00Z'));
  assertEquals(desde.toISOString(), '2026-08-01T05:00:00.000Z');
  assertEquals(hasta.toISOString(), '2026-09-01T05:00:00.000Z');
});

Deno.test('convierte un día solicitado por la UI desde Lima a UTC', () => {
  assertEquals(inicioDiaEnLima('2026-08-31').toISOString(), '2026-08-31T05:00:00.000Z');
});

Deno.test('respeta el cambio de día calendario de Lima alrededor de medianoche', () => {
  const antesDelCambioDeMes = new Date('2026-09-01T04:59:59.999Z');
  const despuesDelCambioDeMes = new Date('2026-09-01T05:00:00.000Z');

  assertEquals(
    inicioYFinMesEnLima(antesDelCambioDeMes).desde.toISOString(),
    '2026-08-01T05:00:00.000Z',
  );
  assertEquals(
    inicioYFinMesEnLima(despuesDelCambioDeMes).desde.toISOString(),
    '2026-09-01T05:00:00.000Z',
  );
  assertEquals(inicioDiaEnLima('2026-08-30').toISOString(), '2026-08-30T05:00:00.000Z');
  assertEquals(inicioDiaEnLima('2026-08-31').toISOString(), '2026-08-31T05:00:00.000Z');
});

Deno.test('rechaza una fecha no válida', () => {
  assertThrows(() => inicioDiaEnLima('31/08/2026'));
});
