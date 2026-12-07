import { debeActualizarSuscripcion } from '../supabase/functions/_shared/subscription-state.ts';

Deno.test('preserva una suscripción exenta frente a webhooks', () => {
  if (debeActualizarSuscripcion('exenta')) {
    throw new Error('Una suscripción exenta no debe ser modificada por el webhook');
  }
});

Deno.test('permite actualizar estados comerciales normales', () => {
  for (const estado of ['trial', 'activa', 'impaga', 'vencida', 'cancelada', null]) {
    if (!debeActualizarSuscripcion(estado)) {
      throw new Error(`El estado ${String(estado)} debería poder actualizarse`);
    }
  }
});
