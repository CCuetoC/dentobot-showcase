export class TimeoutError extends Error {
  constructor(message = "La solicitud tardó demasiado. Intenta nuevamente.") {
    super(message);
    this.name = "TimeoutError";
  }
}

export const fetchWithTimeout = async (input, init = {}, timeoutMs = 10000) => {
  const controller = new AbortController();
  const upstreamSignal = init.signal;
  let timedOut = false;
  const abort = () => controller.abort();
  upstreamSignal?.addEventListener("abort", abort, { once: true });
  if (upstreamSignal?.aborted) controller.abort();
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new TimeoutError();
    throw error;
  } finally {
    clearTimeout(timer);
    upstreamSignal?.removeEventListener("abort", abort);
  }
};
