import {
  assert,
  assertEquals,
  assertMatch,
  assertNotMatch,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  captureSentryException,
  pseudonymize,
  recordLangfuseGeneration,
} from "../supabase/functions/_shared/observability.ts";

const ENVIRONMENT_KEYS = [
  "SENTRY_DSN",
  "SENTRY_ENVIRONMENT",
  "SENTRY_RELEASE",
  "LANGFUSE_ENABLED",
  "LANGFUSE_PUBLIC_KEY",
  "LANGFUSE_SECRET_KEY",
  "LANGFUSE_BASE_URL",
  "LANGFUSE_SAMPLE_RATE",
  "OBSERVABILITY_TIMEOUT_MS",
  "DENTOBOT_INTERNAL_HMAC_SECRET",
];

function saveEnvironment(): Map<string, string | undefined> {
  return new Map(ENVIRONMENT_KEYS.map((key) => [key, Deno.env.get(key)]));
}

function restoreEnvironment(snapshot: Map<string, string | undefined>): void {
  for (const key of ENVIRONMENT_KEYS) {
    const value = snapshot.get(key);
    if (value === undefined) Deno.env.delete(key);
    else Deno.env.set(key, value);
  }
}

Deno.test("pseudonimiza de forma estable sin devolver el valor original", async () => {
  const snapshot = saveEnvironment();
  try {
    Deno.env.set("DENTOBOT_INTERNAL_HMAC_SECRET", "test-only-secret");
    const first = await pseudonymize("tenant-real-123");
    const second = await pseudonymize("tenant-real-123");
    const different = await pseudonymize("tenant-real-456");
    assert(first);
    assertEquals(first, second);
    assert(first !== different);
    assertNotMatch(first, /tenant-real/u);
  } finally {
    restoreEnvironment(snapshot);
  }
});

Deno.test("Sentry envía un evento sanitizado y no bloquea sin proveedor", async () => {
  const snapshot = saveEnvironment();
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response("", { status: 200 });
  };
  try {
    Deno.env.set("SENTRY_DSN", "https://public@example.test/123");
    Deno.env.set("SENTRY_ENVIRONMENT", "test");
    Deno.env.set("SENTRY_RELEASE", "test-release");
    Deno.env.set("DENTOBOT_INTERNAL_HMAC_SECRET", "test-only-secret");
    await captureSentryException(
      new Error("OPENAI_PROVIDER_ERROR patient@example.com +51999123456"),
      {
        functionName: "telegram-bot",
        stage: "clinical_extraction",
        tenantId: "tenant-real-123",
        correlationId: "correlation-real-123",
      },
    );
    assertEquals(calls.length, 1);
    assertMatch(calls[0].url, /example\.test\/api\/123\/envelope/u);
    const body = String(calls[0].init?.body || "");
    assertNotMatch(body, /patient@example\.com/u);
    assertNotMatch(body, /\+51999123456/u);
    assertMatch(body, /OPENAI_PROVIDER_ERROR/u);
    assertNotMatch(body, /tenant-real-123/u);

    Deno.env.delete("SENTRY_DSN");
    calls.length = 0;
    await captureSentryException(new Error("OPENAI_PROVIDER_ERROR"), {
      functionName: "telegram-bot",
    });
    assertEquals(calls.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment(snapshot);
  }
});

Deno.test("Langfuse envía OTLP con tokens y sin prompts ni datos clínicos", async () => {
  const snapshot = saveEnvironment();
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response("", { status: 200 });
  };
  try {
    Deno.env.set("LANGFUSE_ENABLED", "true");
    Deno.env.set("LANGFUSE_PUBLIC_KEY", "public-key");
    Deno.env.set("LANGFUSE_SECRET_KEY", "secret-key");
    Deno.env.set("LANGFUSE_BASE_URL", "https://us.cloud.langfuse.com");
    Deno.env.set("LANGFUSE_SAMPLE_RATE", "1");
    Deno.env.set("DENTOBOT_INTERNAL_HMAC_SECRET", "test-only-secret");
    await recordLangfuseGeneration(
      {
        functionName: "telegram-bot",
        stage: "clinical_extraction",
        inputKind: "text",
        tenantId: "tenant-real-123",
        correlationId: "correlation-real-123",
      },
      {
        provider: "gemini",
        model: "gemini-3.8-flash",
        operation: "extraction",
        status: "success",
        durationMs: 123,
        requestId: "req_safe_123",
        inputTokens: 10,
        outputTokens: 20,
        totalTokens: 30,
      },
    );
    assertEquals(calls.length, 1);
    assertEquals(
      calls[0].url,
      "https://us.cloud.langfuse.com/api/public/otel/v1/traces",
    );
    const body = String(calls[0].init?.body || "");
    assertMatch(body, /gemini-3\.8-flash/u);
    assertMatch(body, /Google Gemini/u);
    assertMatch(body, /gen_ai\.request\.id/u);
    assertMatch(body, /"intValue":"30"/u);
    assertNotMatch(body, /tenant-real-123/u);
    assertNotMatch(body, /patient@example\.com/u);
    assertNotMatch(body, /prompt|respuesta|procedimiento clínico/u);
    assertNotMatch(body, /cost|price|monto/u);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment(snapshot);
  }
});

Deno.test("fallo o timeout de Langfuse es fail-open", async () => {
  const snapshot = saveEnvironment();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("Aborted", "AbortError")));
    });
  try {
    Deno.env.set("LANGFUSE_ENABLED", "true");
    Deno.env.set("LANGFUSE_PUBLIC_KEY", "public-key");
    Deno.env.set("LANGFUSE_SECRET_KEY", "secret-key");
    Deno.env.set("LANGFUSE_SAMPLE_RATE", "1");
    Deno.env.set("OBSERVABILITY_TIMEOUT_MS", "50");
    await recordLangfuseGeneration(
      { functionName: "telegram-bot", correlationId: "correlation" },
      {
        model: "gpt-transcribe",
        operation: "transcription",
        status: "error",
        durationMs: 50,
        errorCode: "OPENAI_TRANSCRIPTION_TIMEOUT",
      },
    );
    assert(true);
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnvironment(snapshot);
  }
});
