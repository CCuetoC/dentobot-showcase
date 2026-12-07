import { redondearDinero } from './money.ts';

export type SubscriptionPeriod = 'mensual' | 'anual';

export interface PaymentAmountInput {
  amount: unknown;
  currency: unknown;
  expectedAmount: number;
  expectedCurrency: string;
}

export function validatePaymentAmount(input: PaymentAmountInput): string | null {
  const amount = Number(input.amount);
  const expectedCurrency = input.expectedCurrency.trim().toUpperCase();
  const currency = String(input.currency || '').trim().toUpperCase();

  if (!expectedCurrency || currency !== expectedCurrency) return 'PAYMENT_CURRENCY_MISMATCH';
  if (!Number.isFinite(amount) || !Number.isFinite(input.expectedAmount)) return 'PAYMENT_AMOUNT_INVALID';
  if (redondearDinero(amount) !== redondearDinero(input.expectedAmount)) return 'PAYMENT_AMOUNT_MISMATCH';
  return null;
}
