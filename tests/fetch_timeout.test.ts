import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { fetchConTimeout } from '../supabase/functions/telegram-bot/utils/fetch-timeout.ts';

Deno.test('fetchConTimeout devuelve la respuesta cuando completa a tiempo', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('ok', { status: 200 });
  try {
    const response = await fetchConTimeout('https://example.test', {}, 50, 'TIMEOUT');
    assertEquals(response.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test('fetchConTimeout lanza el código tipado al exceder el límite', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
  });
  try {
    await assertRejects(
      () => fetchConTimeout('https://example.test', {}, 5, 'OPENAI_TIMEOUT'),
      Error,
      'OPENAI_TIMEOUT',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
