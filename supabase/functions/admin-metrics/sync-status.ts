export type OpenAISyncState = "actualizado" | "atrasado" | "fallido";

export interface OpenAISyncStatus {
  estado: OpenAISyncState;
  ultimaSincronizacionAt: string | null;
  edadHoras: number | null;
}

const STALE_AFTER_HOURS = 36;

export function calcularEstadoSincronizacionOpenAI(
  lastSyncAt: string | null,
  now = new Date(),
): OpenAISyncStatus {
  const timestamp = lastSyncAt ? Date.parse(lastSyncAt) : Number.NaN;
  if (!Number.isFinite(timestamp) || !Number.isFinite(now.getTime())) {
    return { estado: "fallido", ultimaSincronizacionAt: null, edadHoras: null };
  }

  const edadHoras = Math.max(0, (now.getTime() - timestamp) / (60 * 60 * 1000));
  return {
    estado: edadHoras > STALE_AFTER_HOURS ? "atrasado" : "actualizado",
    ultimaSincronizacionAt: new Date(timestamp).toISOString(),
    edadHoras: Math.round(edadHoras * 100) / 100,
  };
}
