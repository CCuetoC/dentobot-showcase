export class FetchTimeoutError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'FetchTimeoutError';
  }
}

export const FETCH_TIMEOUTS_MS = {
  supabase: 10_000,
  storage: 10_000,
  mercadoPago: 10_000,
  internalFunction: 20_000,
} as const;

export async function fetchConTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number,
  timeoutCode: string,
): Promise<Response> {
  const controller = new AbortController();
  const upstreamSignal = init.signal;
  let timedOut = false;
  const abort = () => controller.abort();

  upstreamSignal?.addEventListener('abort', abort, { once: true });
  if (upstreamSignal?.aborted) controller.abort();

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new FetchTimeoutError(timeoutCode);
    throw error;
  } finally {
    clearTimeout(timeoutId);
    upstreamSignal?.removeEventListener('abort', abort);
  }
}
