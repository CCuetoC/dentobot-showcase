export const INTERNAL_REQUEST_MAX_AGE_SECONDS = 5 * 60;

export interface InternalPdfRequest {
  action: 'send_quotation_pdf';
  tracker_id: string;
  tenant_id: string;
  telegram_user_id: number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/**
 * Accept only the exact internal contract. Unknown properties are rejected so
 * a caller cannot sign a body whose authorization meaning changes silently.
 */
export function parseInternalPdfRequest(value: unknown): InternalPdfRequest | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value).sort();
  if (keys.join('|') !== 'action|telegram_user_id|tenant_id|tracker_id') return null;
  if (value.action !== 'send_quotation_pdf') return null;
  if (!isUuid(value.tracker_id) || !isUuid(value.tenant_id)) return null;
  if (!Number.isSafeInteger(value.telegram_user_id) || Number(value.telegram_user_id) <= 0) return null;
  return {
    action: 'send_quotation_pdf',
    tracker_id: value.tracker_id.toLowerCase(),
    tenant_id: value.tenant_id.toLowerCase(),
    telegram_user_id: Number(value.telegram_user_id),
  };
}

export function canonicalInternalPdfRequest(request: InternalPdfRequest): string {
  return JSON.stringify({
    action: request.action,
    tracker_id: request.tracker_id,
    tenant_id: request.tenant_id,
    telegram_user_id: request.telegram_user_id,
  });
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toHex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
}

export function secureEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function signInternalPdfRequest(
  secret: string,
  timestampSeconds: number,
  request: InternalPdfRequest,
): Promise<string> {
  return hmacHex(secret, `${timestampSeconds}.${canonicalInternalPdfRequest(request)}`);
}

export interface InternalRequestVerification {
  valid: boolean;
  request: InternalPdfRequest | null;
  reason?: 'missing_headers' | 'invalid_timestamp' | 'stale_timestamp' | 'invalid_body' | 'invalid_signature';
}

export async function verifyInternalPdfRequest(input: {
  secret: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  body: unknown;
  nowSeconds?: number;
}): Promise<InternalRequestVerification> {
  if (!input.secret || !input.timestampHeader || !input.signatureHeader) {
    return { valid: false, request: null, reason: 'missing_headers' };
  }
  if (!/^\d{1,12}$/.test(input.timestampHeader) || !SIGNATURE_PATTERN.test(input.signatureHeader)) {
    return { valid: false, request: null, reason: 'invalid_timestamp' };
  }
  const timestampSeconds = Number(input.timestampHeader);
  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > INTERNAL_REQUEST_MAX_AGE_SECONDS) {
    return { valid: false, request: null, reason: 'stale_timestamp' };
  }
  const request = parseInternalPdfRequest(input.body);
  if (!request) return { valid: false, request: null, reason: 'invalid_body' };
  const expected = await signInternalPdfRequest(input.secret, timestampSeconds, request);
  if (!secureEqual(expected, input.signatureHeader.toLowerCase())) {
    return { valid: false, request: null, reason: 'invalid_signature' };
  }
  return { valid: true, request };
}
