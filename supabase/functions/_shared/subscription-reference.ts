export type SubscriptionPeriod = 'mensual' | 'anual';
export type SubscriptionMethod = 'tarjeta' | 'yape';

export interface SubscriptionReference {
  subscriptionId: string;
  dentistId: string;
  method: SubscriptionMethod;
  period: SubscriptionPeriod;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

function uuidToCompact(uuid: string): string {
  const hex = uuid.replaceAll('-', '').toLowerCase();
  let binary = '';
  for (let index = 0; index < hex.length; index += 2) {
    binary += String.fromCharCode(Number.parseInt(hex.slice(index, index + 2), 16));
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function compactToUuid(value: string): string | null {
  if (!/^[A-Za-z0-9_-]{22}$/.test(value)) return null;
  try {
    const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/') + '==');
    if (binary.length !== 16) return null;
    const hex = [...binary].map((character) => character.charCodeAt(0).toString(16).padStart(2, '0')).join('');
    const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    return new RegExp(`^${UUID}$`, 'i').test(uuid) ? uuid : null;
  } catch {
    return null;
  }
}

export function createSubscriptionReference(input: SubscriptionReference): string {
  const method = input.method === 'tarjeta' ? 't' : 'y';
  const period = input.period === 'mensual' ? 'm' : 'a';
  return `db1.${uuidToCompact(input.subscriptionId)}.${uuidToCompact(input.dentistId)}.${method}.${period}`;
}

export function parseSubscriptionReference(reference: unknown): SubscriptionReference | null {
  if (typeof reference !== 'string') return null;
  const compactMatch = reference.match(/^db1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{22})\.(t|y)\.(m|a)$/);
  if (compactMatch) {
    const subscriptionId = compactToUuid(compactMatch[1]);
    const dentistId = compactToUuid(compactMatch[2]);
    if (!subscriptionId || !dentistId) return null;
    return {
      subscriptionId,
      dentistId,
      method: compactMatch[3] === 't' ? 'tarjeta' : 'yape',
      period: compactMatch[4] === 'm' ? 'mensual' : 'anual',
    };
  }

  // Accept references generated before the 64-character provider limit was enforced.
  const match = reference.match(
    new RegExp(`^suscripcion_(${UUID})_dentista_(${UUID})_(tarjeta|yape)_(mensual|anual)$`, 'i'),
  );
  if (!match) return null;
  return {
    subscriptionId: match[1].toLowerCase(),
    dentistId: match[2].toLowerCase(),
    method: match[3].toLowerCase() as SubscriptionMethod,
    period: match[4].toLowerCase() as SubscriptionPeriod,
  };
}
