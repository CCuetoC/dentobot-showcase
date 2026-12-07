export interface MetricsRange {
  desde: string;
  hasta: string;
}

const MAX_RANGE_MS = 366 * 24 * 60 * 60 * 1000;

function parseDate(value: string | null): Date | null {
  if (!value?.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseMetricsRange(
  searchParams: URLSearchParams,
  now = new Date(),
): MetricsRange {
  const hasta = parseDate(searchParams.get('hasta')) ?? now;
  const desde = parseDate(searchParams.get('desde'))
    ?? new Date(hasta.getTime() - 30 * 24 * 60 * 60 * 1000);

  if (desde >= hasta) {
    throw new Error('El intervalo debe cumplir desde < hasta');
  }

  if (hasta.getTime() - desde.getTime() > MAX_RANGE_MS) {
    throw new Error('El intervalo máximo permitido es de 366 días');
  }

  return {
    desde: desde.toISOString(),
    hasta: hasta.toISOString(),
  };
}
