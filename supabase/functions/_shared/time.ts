const LIMA_TIME_ZONE = 'America/Lima';
const LIMA_UTC_OFFSET_HOURS = 5;

function partesFechaLima(now: Date): { year: number; month: number } {
  if (!Number.isFinite(now.getTime())) throw new Error('INVALID_DATE');

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: LIMA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  if (!Number.isInteger(year) || !Number.isInteger(month)) throw new Error('INVALID_DATE');
  return { year, month };
}

/** Convierte el inicio de un día calendario de Lima en un instante UTC. */
export function inicioDiaEnLima(dateOnly: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) throw new Error('INVALID_DATE');
  const date = new Date(`${dateOnly}T${String(LIMA_UTC_OFFSET_HOURS).padStart(2, '0')}:00:00.000Z`);
  if (!Number.isFinite(date.getTime())) throw new Error('INVALID_DATE');
  return date;
}

/** Devuelve límites semiabiertos [desde, hasta) del mes calendario en Lima. */
export function inicioYFinMesEnLima(now: Date = new Date()): { desde: Date; hasta: Date } {
  const { year, month } = partesFechaLima(now);
  return {
    desde: new Date(Date.UTC(year, month - 1, 1, LIMA_UTC_OFFSET_HOURS)),
    hasta: new Date(Date.UTC(year, month, 1, LIMA_UTC_OFFSET_HOURS)),
  };
}
