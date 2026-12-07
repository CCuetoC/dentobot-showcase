import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  fetchConTimeout,
  FetchTimeoutError,
} from '../supabase/functions/_shared/fetch-timeout.ts';

Deno.test('fetch compartido devuelve respuestas a tiempo', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('ok', { status: 200 });
  try {
    const response = await fetchConTimeout('https://example.test', {}, 50, 'TIMEOUT');
    assertEquals(response.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test('fetch compartido convierte el aborto por timeout en un error tipado', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });
  try {
    await assertRejects(
      () => fetchConTimeout('https://example.test', {}, 5, 'SUPABASE_TIMEOUT'),
      FetchTimeoutError,
      'SUPABASE_TIMEOUT',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
