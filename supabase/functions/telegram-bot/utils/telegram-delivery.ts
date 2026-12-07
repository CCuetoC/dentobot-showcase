const TELEGRAM_RETRYABLE_OR_AMBIGUOUS_STATUS_CODES = new Set([
  408,
  409,
  425,
  429,
]);

function obtenerCodigoHTTP(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;

  const candidato = error as Record<string, unknown>;
  for (
    const valor of [
      candidato.error_code,
      candidato.status,
      candidato.statusCode,
    ]
  ) {
    if (typeof valor === "number" && Number.isInteger(valor)) return valor;
  }
  return null;
}

/**
 * Telegram rechazó la petición antes de aceptar el archivo. Estos estados
 * son fallos definitivos de la solicitud actual y permiten liberar el lease.
 * Un timeout, 409/429, 5xx o error de red no ofrece esa certeza.
 */
export function esRechazoTelegramAntesDeEnviar(error: unknown): boolean {
  const codigo = obtenerCodigoHTTP(error);
  return codigo !== null &&
    codigo >= 400 &&
    codigo < 500 &&
    !TELEGRAM_RETRYABLE_OR_AMBIGUOUS_STATUS_CODES.has(codigo);
}

/**
 * Una respuesta con message_id o cualquier error sin un rechazo definitivo
 * debe conservarse como entrega incierta para impedir un reenvío ciego.
 */
export function debeMarcarEntregaIncierta(
  error: unknown,
  telegramMessageId: number | null,
): boolean {
  if (telegramMessageId !== null) return true;
  return !esRechazoTelegramAntesDeEnviar(error);
}
