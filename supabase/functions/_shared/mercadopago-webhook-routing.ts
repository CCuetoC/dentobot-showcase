export type MercadoPagoWebhookIntegration = 'orders' | 'checkout_pro' | 'subscriptions';

export function normalizeMercadoPagoNotificationType(input: {
  queryType?: string | null;
  queryTopic?: string | null;
  bodyType?: string | null;
}): string {
  const rawType = [input.queryType, input.bodyType, input.queryTopic]
    .map((value) => value?.trim())
    .find((value) => Boolean(value)) || '';

  return rawType === 'topic_merchant_order_wh' ? 'merchant_order' : rawType;
}

export function isMerchantOrderNotification(notificationType: string): boolean {
  return notificationType === 'merchant_order' || notificationType === 'topic_merchant_order_wh';
}

export function integrationsForNotificationType(
  notificationType: string,
): MercadoPagoWebhookIntegration[] {
  if (notificationType === 'subscription_preapproval'
    || notificationType === 'subscription_authorized_payment'
    || notificationType === 'preapproval') {
    return ['subscriptions'];
  }

  // Subscription payments use the generic `payment` topic too. Try the
  // subscription secret in addition to the Checkout Pro credentials; the
  // signature determines which access token is used afterward.
  if (notificationType === 'payment') {
    return ['checkout_pro', 'orders', 'subscriptions'];
  }

  return ['checkout_pro', 'orders'];
}
