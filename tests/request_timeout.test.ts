import {
  assertEquals,
  assertRejects,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { fetchWithTimeout, TimeoutError } from "../public/request.js";

Deno.test("distingue timeout de cancelación intencional", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Timed out", "AbortError")), { once: true });
      }) as Promise<Response>;
    await assertRejects(() => fetchWithTimeout("/slow", {}, 5), TimeoutError);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("propaga un AbortError sin convertirlo en timeout", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = () =>
      Promise.reject(new DOMException("Aborted", "AbortError"));
    const request = fetchWithTimeout("/cancel", {}, 1000);
    try {
      await request;
      throw new Error("La petición debía cancelarse.");
    } catch (error) {
      assertEquals(error instanceof Error ? error.name : "", "AbortError");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
