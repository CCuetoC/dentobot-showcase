const MIN_SECRET_LENGTH = 16;

/**
 * Valida el secreto que Telegram envía con cada webhook.
 * La validación falla cerrada si el secreto no está configurado o es inseguro.
 */
export function validarSecretoTelegram(configuredSecret: string, receivedSecret: string | null): boolean {
  if (configuredSecret.length < MIN_SECRET_LENGTH || !receivedSecret) return false;

  const expected = new TextEncoder().encode(configuredSecret);
  const received = new TextEncoder().encode(receivedSecret);
  if (expected.length !== received.length) return false;

  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected[index] ^ received[index];
  }
  return difference === 0;
}
