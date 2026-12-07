import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { respuestaTrasFalloWebhook } from "../supabase/functions/telegram-bot/utils/telegram-webhook.ts";

async function jsonResponse(
  response: Response,
): Promise<Record<string, unknown>> {
  return await response.json() as Record<string, unknown>;
}

Deno.test("un fallo de procesamiento responde 5xx y conserva el estado failed", async () => {
  const response = respuestaTrasFalloWebhook({ status: "failed", intentos: 1 });
  assertEquals(response.status, 500);
  assertEquals(await jsonResponse(response), {
    ok: true,
    processed: false,
    dead_letter: false,
  });
});

Deno.test("el tercer fallo responde 200 y termina en dead_letter", async () => {
  const response = respuestaTrasFalloWebhook({
    status: "dead_letter",
    intentos: 3,
  });
  assertEquals(response.status, 200);
  assertEquals(await jsonResponse(response), {
    ok: true,
    processed: false,
    dead_letter: true,
  });
});

Deno.test("un estado de fallo ausente conserva la respuesta 5xx", async () => {
  const response = respuestaTrasFalloWebhook(null);
  assertEquals(response.status, 500);
  assertEquals(await jsonResponse(response), {
    ok: true,
    processed: false,
    dead_letter: false,
  });
});
