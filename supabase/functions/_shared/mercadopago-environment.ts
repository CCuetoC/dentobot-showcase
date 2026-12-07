export type MercadoPagoEnvironment = 'test' | 'production';

export interface MercadoPagoEnvironmentInput {
  queryEnvironment?: string | null;
  fallbackEnvironment?: string | null;
}

export interface MercadoPagoNotificationEnvironmentInput {
  requestEnvironment: MercadoPagoEnvironment;
  liveMode?: boolean | null;
  simulatorEnabled: boolean;
}

export interface MercadoPagoNotificationEnvironment {
  accepted: boolean;
  apiEnvironment: MercadoPagoEnvironment;
  signatureEnvironment: MercadoPagoEnvironment;
  reason?: 'LIVE_MODE_REQUIRED' | 'LIVE_MODE_MUST_USE_PRODUCTION' | 'SIMULATOR_DISABLED';
}

export function resolveMercadoPagoEnvironment(
  input: MercadoPagoEnvironmentInput,
): MercadoPagoEnvironment {
  const queryEnvironment = input.queryEnvironment?.trim().toLowerCase();
  if (queryEnvironment === 'test' || queryEnvironment === 'production') {
    return queryEnvironment;
  }

  return input.fallbackEnvironment?.trim().toLowerCase() === 'production'
    ? 'production'
    : 'test';
}

/**
 * Keep provider mode and credentials aligned. A simulator notification is
 * always queried with test credentials, even when the old simulator UI sends
 * it to the production URL. This prevents a test event from granting access
 * in production.
 */
export function resolveMercadoPagoNotificationEnvironment(
  input: MercadoPagoNotificationEnvironmentInput,
): MercadoPagoNotificationEnvironment {
  if (input.liveMode === true) {
    if (input.requestEnvironment !== 'production') {
      return {
        accepted: false,
        apiEnvironment: input.requestEnvironment,
        signatureEnvironment: input.requestEnvironment,
        reason: 'LIVE_MODE_MUST_USE_PRODUCTION',
      };
    }
    return {
      accepted: true,
      apiEnvironment: 'production',
      signatureEnvironment: 'production',
    };
  }

  if (input.liveMode === false) {
    if (!input.simulatorEnabled) {
      return {
        accepted: false,
        apiEnvironment: 'test',
        signatureEnvironment: 'test',
        reason: 'SIMULATOR_DISABLED',
      };
    }
    return {
      accepted: true,
      apiEnvironment: 'test',
      signatureEnvironment: 'test',
    };
  }

  return {
    accepted: false,
    apiEnvironment: input.requestEnvironment,
    signatureEnvironment: input.requestEnvironment,
    reason: 'LIVE_MODE_REQUIRED',
  };
}
