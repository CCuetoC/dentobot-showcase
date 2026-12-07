export type PrepaidPaymentStatus = 'aprobado' | 'reembolsado' | 'rechazado' | 'pendiente';

export function prepaidPaymentStatus(status: unknown): PrepaidPaymentStatus {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'refunded') return 'reembolsado';
  if (['approved', 'processed', 'accredited'].includes(normalized)) return 'aprobado';
  if (['rejected', 'cancelled', 'cancelled_by_user'].includes(normalized)) return 'rechazado';
  return 'pendiente';
}
