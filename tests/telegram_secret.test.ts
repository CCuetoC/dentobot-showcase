import { validarSecretoTelegram } from '../supabase/functions/telegram-bot/utils/telegram-secret.ts';

Deno.test('rechaza un secreto no configurado o inseguro', () => {
  if (validarSecretoTelegram('', null)) throw new Error('No debe aceptar un secreto ausente');
  if (validarSecretoTelegram('corto', 'corto')) throw new Error('No debe aceptar un secreto inseguro');
  if (validarSecretoTelegram('1234567890123456', null)) throw new Error('No debe aceptar un secreto recibido ausente');
});

Deno.test('acepta el secreto correcto y rechaza longitud o caracteres distintos', () => {
  const secret = 'telegram-secret-123';
  if (!validarSecretoTelegram(secret, secret)) throw new Error('Debe aceptar el secreto correcto');
  if (validarSecretoTelegram(secret, 'telegram-secret-12')) throw new Error('No debe aceptar longitud distinta');
  if (validarSecretoTelegram(secret, 'telegram-secret-124')) throw new Error('No debe aceptar caracteres distintos');
});
