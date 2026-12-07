export interface TelegramWebhookFailureState {
  status?: string;
  intentos?: number;
}

export function respuestaWebhook(
  extra: Record<string, unknown>,
  status: number,
): Response {
  return new Response(JSON.stringify({ ok: true, ...extra }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function respuestaTrasFalloWebhook(
  failure: TelegramWebhookFailureState | null,
): Response {
  const deadLetter = failure?.status === "dead_letter";
  return respuestaWebhook(
    { processed: false, dead_letter: deadLetter },
    deadLetter ? 200 : 500,
  );
}
