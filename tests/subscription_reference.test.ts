import { createSubscriptionReference, parseSubscriptionReference } from '../supabase/functions/_shared/subscription-reference.ts';

const input = {
  subscriptionId: '123e4567-e89b-12d3-a456-426614174000',
  dentistId: '987e6543-e21b-12d3-a456-426614174000',
  method: 'tarjeta' as const,
  period: 'mensual' as const,
};

Deno.test('correlaciona una referencia con la suscripción y tenant exactos', () => {
  const reference = createSubscriptionReference(input);
  if (reference.length > 64) throw new Error(`La referencia supera el límite de Mercado Pago: ${reference.length}`);
  const parsed = parseSubscriptionReference(reference);
  if (JSON.stringify(parsed) !== JSON.stringify(input)) throw new Error('La referencia no se pudo recuperar exactamente');
});

Deno.test('rechaza referencias antiguas o malformadas sin correlación', () => {
  if (parseSubscriptionReference('dentista_123e4567-e89b-12d3-a456-426614174000_tarjeta_mensual')) {
    throw new Error('No debe aceptar una referencia sin suscripcion_id');
  }
  if (parseSubscriptionReference('suscripcion_no-valida')) throw new Error('No debe aceptar una referencia inválida');
});
