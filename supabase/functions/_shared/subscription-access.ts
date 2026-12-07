export interface SubscriptionAccess {
  permitido: boolean;
  motivo: string;
  estado: string | null;
  cotizaciones_emitidas: number;
  limite_prueba: number;
  fecha_fin: string | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

/**
 * Normaliza la única fuente de autorización comercial para que los callers
 * fallen cerrados si el RPC devuelve una forma inesperada.
 */
export function normalizeSubscriptionAccess(value: unknown): SubscriptionAccess {
  const row = Array.isArray(value) ? asRecord(value[0]) : asRecord(value);
  return {
    permitido: row.permitido === true,
    motivo: typeof row.motivo === 'string' && row.motivo.trim() ? row.motivo : 'error_acceso',
    estado: typeof row.estado === 'string' ? row.estado : null,
    cotizaciones_emitidas: Number.isFinite(Number(row.cotizaciones_emitidas))
      ? Number(row.cotizaciones_emitidas)
      : 0,
    limite_prueba: Number.isFinite(Number(row.limite_prueba))
      ? Number(row.limite_prueba)
      : 30,
    fecha_fin: typeof row.fecha_fin === 'string' ? row.fecha_fin : null,
  };
}

export function commercialAccessAllowed(access: SubscriptionAccess): boolean {
  return access.permitido === true && access.motivo !== 'error_acceso';
}
