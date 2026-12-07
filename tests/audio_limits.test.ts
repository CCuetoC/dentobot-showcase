import {
  assertEquals,
  assertRejects,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  AudioSizeLimitError,
  MAX_AUDIO_BYTES,
  readResponseBytesWithLimit,
} from "../supabase/functions/telegram-bot/utils/audio-limits.ts";

Deno.test("lee audio pequeño dentro del límite", async () => {
  const response = new Response(new Uint8Array([1, 2, 3]), {
    headers: { "content-length": "3" },
  });
  assertEquals(
    await readResponseBytesWithLimit(response, 3),
    new Uint8Array([1, 2, 3]),
  );
});

Deno.test("rechaza un tamaño declarado mayor al límite antes de leer el cuerpo", async () => {
  const response = new Response(new Uint8Array([1]), {
    headers: { "content-length": String(MAX_AUDIO_BYTES + 1) },
  });
  await assertRejects(
    () => readResponseBytesWithLimit(response),
    AudioSizeLimitError,
    "AUDIO_TOO_LARGE",
  );
});

Deno.test("rechaza un stream que supera el límite durante la lectura", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1, 2]));
      controller.enqueue(new Uint8Array([3, 4]));
      controller.close();
    },
  });
  await assertRejects(
    () => readResponseBytesWithLimit(new Response(body), 3),
    AudioSizeLimitError,
    "AUDIO_TOO_LARGE",
  );
});
