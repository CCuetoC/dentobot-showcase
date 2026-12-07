export type CurrencyCode = 'PEN' | 'USD' | 'EUR';

/** Única regla de redondeo para valores monetarios calculados. */
export function redondearDinero(amount: number): number {
  if (!Number.isFinite(amount)) throw new Error('INVALID_MONEY_VALUE');
  return Number(amount.toFixed(2));
}

export function currencySymbol(currency?: string | null): string {
  const code = currency?.slice(0, 3).toUpperCase();
  switch (code) {
    case 'USD':
      return '$';
    case 'EUR':
      return '€';
    case 'PEN':
    default:
      return 'S/';
  }
}

export function formatMoney(amount: number, currency?: string | null): string {
  return `${currencySymbol(currency)} ${redondearDinero(Number(amount || 0)).toFixed(2)}`;
}
