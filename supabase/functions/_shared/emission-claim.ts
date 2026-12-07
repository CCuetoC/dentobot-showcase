export type EmissionClaimStatus =
  | "reclamada"
  | "ya_en_proceso"
  | "prueba_agotada"
  | "sin_acceso"
  | "error_acceso";

export interface EmissionClaimResult {
  resultado: EmissionClaimStatus;
  cotizaciones_confirmadas: number;
  emisiones_reservadas: number;
  limite_prueba: number;
  estado_suscripcion: string | null;
}

const ESTADOS_VALIDOS = new Set<EmissionClaimStatus>([
  "reclamada",
  "ya_en_proceso",
  "prueba_agotada",
  "sin_acceso",
  "error_acceso",
]);

function numeroNoNegativo(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function normalizarResultadoReclamo(data: unknown): EmissionClaimResult {
  const row = Array.isArray(data) ? data[0] : data;
  const candidate = row && typeof row === "object"
    ? row as Record<string, unknown>
    : {};
  const resultado = candidate.resultado;

  return {
    resultado: typeof resultado === "string" &&
        ESTADOS_VALIDOS.has(resultado as EmissionClaimStatus)
      ? resultado as EmissionClaimStatus
      : "error_acceso",
    cotizaciones_confirmadas: numeroNoNegativo(
      candidate.cotizaciones_confirmadas,
    ),
    emisiones_reservadas: numeroNoNegativo(candidate.emisiones_reservadas),
    limite_prueba: numeroNoNegativo(candidate.limite_prueba, 30),
    estado_suscripcion: typeof candidate.estado_suscripcion === "string"
      ? candidate.estado_suscripcion
      : null,
  };
}

export function mensajeResultadoReclamo(result: EmissionClaimResult): string {
  switch (result.resultado) {
    case "ya_en_proceso":
      return "ℹ️ Esta cotización ya se está procesando o ya fue emitida. Revisa el chat antes de intentarlo nuevamente.";
    case "prueba_agotada":
      return `⏳ Tu prueba gratuita de ${result.limite_prueba} cotizaciones emitidas ya terminó. Activa un plan para emitir esta cotización.`;
    case "sin_acceso":
      return "⏳ Tu suscripción no está habilitada para emitir cotizaciones.";
    case "error_acceso":
      return "⚠️ No se pudo comprobar tu acceso comercial temporalmente. Inténtalo nuevamente en unos segundos.";
    case "reclamada":
      return "";
  }
}
