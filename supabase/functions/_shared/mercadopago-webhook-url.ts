import type { MercadoPagoEnvironment } from './mercadopago-environment.ts';

export function withMercadoPagoEnvironment(
  webhookUrl: string,
  environment: MercadoPagoEnvironment,
): string {
  const url = new URL(webhookUrl);
  url.searchParams.set('mp_env', environment);
  return url.toString();
}
