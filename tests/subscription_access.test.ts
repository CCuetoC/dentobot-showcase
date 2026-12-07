import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  commercialAccessAllowed,
  normalizeSubscriptionAccess,
} from '../supabase/functions/_shared/subscription-access.ts';

Deno.test('normaliza el acceso comercial y falla cerrado ante una respuesta inválida', () => {
  const access = normalizeSubscriptionAccess(null);
  assertEquals(access, {
    permitido: false,
    motivo: 'error_acceso',
    estado: null,
    cotizaciones_emitidas: 0,
    limite_prueba: 30,
    fecha_fin: null,
  });
  assertEquals(commercialAccessAllowed(access), false);
});

Deno.test('acepta únicamente una respuesta autorizante explícita', () => {
  const access = normalizeSubscriptionAccess([{
    permitido: true,
    motivo: 'suscripcion_activa',
    estado: 'activa',
    cotizaciones_emitidas: 4,
    limite_prueba: 30,
    fecha_fin: '2026-10-14T00:00:00Z',
  }]);
  assertEquals(commercialAccessAllowed(access), true);

  const malformed = normalizeSubscriptionAccess({ permitido: true, motivo: 'error_acceso' });
  assertEquals(commercialAccessAllowed(malformed), false);
});
