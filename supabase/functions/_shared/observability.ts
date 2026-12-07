/**
 * Observabilidad server-side, opcional y fail-open.
 *
 * Este módulo no envía cuerpos HTTP, prompts, respuestas, audio ni texto
 * clínico. Sentry recibe errores clasificados y Langfuse recibe spans OTLP con
 * metadatos operativos allowlisted. Ningún fallo del proveedor debe afectar al
 * flujo principal de DentoBot.
 */

export type ObservabilityInputKind = "audio" | "text" | "correction";
export type AiOperation = "transcription" | "extraction" | "correction";
export type AiGenerationStatus = "success" | "error";

export interface ObservabilityContext {
  functionName: string;
  stage?: string;
  correlationId?: string;
  tenantId?: string;
  inputKind?: ObservabilityInputKind;
}

export interface AiGenerationObservation {
  provider?: "openai" | "gemini";
  model: string;
  operation: AiOperation;
  status: AiGenerationStatus;
  durationMs: number;
  requestId?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  errorCode?: string;
}

const DEFAULT_LANGFUSE_BASE_URL = "https://us.cloud.langfuse.com";
const DEFAULT_TIMEOUT_MS = 750;
const HASH_FALLBACK_SALT = "dentobot-observability-v1";

function env(name: string): string {
  return Deno.env.get(name)?.trim() || "";
}

function timeoutMs(): number {
  const configured = Number(
    env("OBSERVABILITY_TIMEOUT_MS") || DEFAULT_TIMEOUT_MS,
  );
  if (!Number.isFinite(configured)) return DEFAULT_TIMEOUT_MS;
  return Math.min(Math.max(Math.trunc(configured), 50), 5_000);
}

function environment(): string {
  return env("SENTRY_ENVIRONMENT") || env("ENVIRONMENT") || "production";
}

function release(): string | undefined {
  const value = env("SENTRY_RELEASE");
  return value ? value.slice(0, 100) : undefined;
}

function safeValue(
  value: string | undefined | null,
  maxLength = 160,
): string | undefined {
  if (!value) return undefined;
  const normalized = value.replace(/[\r\n\u0000-\u001f\u007f]/gu, "").trim();
  return normalized ? normalized.slice(0, maxLength) : undefined;
}

function safeRequestId(value: string | null | undefined): string | undefined {
  const normalized = safeValue(value, 128);
  return normalized && /^[A-Za-z0-9._:-]+$/u.test(normalized)
    ? normalized
    : undefined;
}

/**
 * Reduce an arbitrary exception to a stable technical code. Raw messages and
 * stack traces are deliberately never returned by this helper.
 */
export function errorCodeFromUnknown(error: unknown): string {
  const raw = error instanceof Error
    ? error.message
    : typeof error === "string"
    ? error
    : "";
  const match = raw.match(/\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+){1,8})(?:\b|:)/u);
  if (match?.[1]) return match[1].slice(0, 100);
  if (/timeout|timed out|abort/iu.test(raw)) return "UPSTREAM_TIMEOUT";
  if (/network|fetch|connection|dns/iu.test(raw)) {
    return "UPSTREAM_NETWORK_ERROR";
  }
  return "UNCLASSIFIED_ERROR";
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Stable but non-reversible reference for correlation and tenant metadata. */
export async function pseudonymize(
  value: string | null | undefined,
): Promise<string | undefined> {
  const normalized = safeValue(value, 256);
  if (!normalized) return undefined;
  const salt = env("DENTOBOT_INTERNAL_HMAC_SECRET") || HASH_FALLBACK_SALT;
  return (await sha256Hex(`${salt}:${normalized}`)).slice(0, 24);
}

function randomHex(bytes: number): string {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return [...values].map((value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

function toUnixNano(milliseconds: number): string {
  return (BigInt(Math.max(0, Math.trunc(milliseconds))) * 1_000_000n)
    .toString();
}

function jsonByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function telemetryFailure(
  provider: "sentry" | "langfuse",
  reason: string,
): void {
  console.warn(JSON.stringify({
    level: "warn",
    event: "observability_provider_failed",
    provider,
    reason: safeValue(reason, 80) || "unknown",
  }));
}

async function postTelemetry(
  provider: "sentry" | "langfuse",
  endpoint: string,
  init: RequestInit,
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs());
  try {
    const response = await fetch(endpoint, {
      ...init,
      signal: controller.signal,
    });
    if (!response.ok) {
      telemetryFailure(provider, `http_${response.status}`);
    }
  } catch (error) {
    telemetryFailure(
      provider,
      error instanceof DOMException && error.name === "AbortError"
        ? "timeout"
        : "network_or_runtime_error",
    );
  } finally {
    clearTimeout(timer);
  }
}

interface SentryDsn {
  endpoint: string;
  publicKey: string;
  dsn: string;
}

function parseSentryDsn(value: string): SentryDsn | null {
  try {
    const parsed = new URL(value);
    const publicKey = decodeURIComponent(parsed.username);
    const path = parsed.pathname.replace(/\/+$/u, "");
    const projectId = path.split("/").filter(Boolean).pop();
    if (
      !["http:", "https:"].includes(parsed.protocol) || !publicKey || !projectId
    ) return null;
    const basePath = path.slice(0, Math.max(0, path.length - projectId.length))
      .replace(/\/+$/u, "");
    return {
      dsn: value,
      publicKey,
      endpoint:
        `${parsed.protocol}//${parsed.host}${basePath}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

function sentryTags(
  context: ObservabilityContext,
  tenantRef?: string,
  correlationRef?: string,
): Record<string, string> {
  const tags: Record<string, string> = {
    function: safeValue(context.functionName, 80) || "unknown",
    environment: environment(),
  };
  const stage = safeValue(context.stage, 80);
  const inputKind = safeValue(context.inputKind, 40);
  const tenant = safeValue(tenantRef, 40);
  const correlation = safeValue(correlationRef, 40);
  const configuredRelease = release();
  if (stage) tags.stage = stage;
  if (inputKind) tags.input_kind = inputKind;
  if (tenant) tags.tenant_ref = tenant;
  if (correlation) tags.correlation_ref = correlation;
  if (configuredRelease) tags.release = configuredRelease;
  return tags;
}

/** Capture one sanitized exception in Sentry using the public Envelope format. */
export async function captureSentryException(
  error: unknown,
  context: ObservabilityContext,
): Promise<void> {
  const dsnValue = env("SENTRY_DSN");
  if (!dsnValue) return;
  const dsn = parseSentryDsn(dsnValue);
  if (!dsn) {
    telemetryFailure("sentry", "invalid_dsn");
    return;
  }

  const [tenantRef, correlationRef] = await Promise.all([
    pseudonymize(context.tenantId),
    pseudonymize(context.correlationId),
  ]);
  const eventId = randomHex(16);
  const code = errorCodeFromUnknown(error);
  const event = {
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: "javascript",
    environment: environment(),
    ...(release() ? { release: release() } : {}),
    level: "error",
    message: code,
    tags: sentryTags(context, tenantRef, correlationRef),
    exception: {
      values: [{ type: "DentoBotError", value: code }],
    },
  };
  const eventBody = JSON.stringify(event);
  const envelope = [
    JSON.stringify({
      event_id: eventId,
      dsn: dsn.dsn,
      sent_at: new Date().toISOString(),
    }),
    JSON.stringify({ type: "event", length: jsonByteLength(eventBody) }),
    eventBody,
    "",
  ].join("\n");

  await postTelemetry("sentry", dsn.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-sentry-envelope" },
    body: envelope,
  });
}

function langfuseBaseUrl(): string {
  return (env("LANGFUSE_BASE_URL") || DEFAULT_LANGFUSE_BASE_URL).replace(
    /\/+$/u,
    "",
  );
}

function langfuseSampled(): boolean {
  const configured = Number(env("LANGFUSE_SAMPLE_RATE") || "1");
  const rate = Number.isFinite(configured)
    ? Math.min(Math.max(configured, 0), 1)
    : 1;
  return rate > 0 && (rate >= 1 || Math.random() < rate);
}

interface OtelAttribute {
  key: string;
  value: { stringValue?: string; intValue?: string };
}

function stringAttribute(
  key: string,
  value: string | undefined,
): OtelAttribute | null {
  const normalized = safeValue(value, 200);
  return normalized ? { key, value: { stringValue: normalized } } : null;
}

function intAttribute(
  key: string,
  value: number | null | undefined,
): OtelAttribute | null {
  return Number.isInteger(value) && Number(value) >= 0
    ? { key, value: { intValue: String(value) } }
    : null;
}

/**
 * Send one generation span to Langfuse using OTLP/HTTP JSON. The payload is
 * intentionally built from an allowlist and contains no prompt or output.
 */
export async function recordLangfuseGeneration(
  context: ObservabilityContext,
  observation: AiGenerationObservation,
): Promise<void> {
  if (env("LANGFUSE_ENABLED").toLowerCase() !== "true") return;
  const publicKey = env("LANGFUSE_PUBLIC_KEY");
  const secretKey = env("LANGFUSE_SECRET_KEY");
  if (!publicKey || !secretKey || !langfuseSampled()) return;

  const [tenantRef, correlationRef, traceId] = await Promise.all([
    pseudonymize(context.tenantId),
    pseudonymize(context.correlationId),
    sha256Hex(`trace:${context.correlationId || crypto.randomUUID()}`),
  ]);
  const now = Date.now();
  const start = now - Math.max(0, Math.trunc(observation.durationMs));
  const spanId = randomHex(8);
  const errorCode = observation.status === "error"
    ? safeValue(observation.errorCode, 100)
    : undefined;
  const attributes = [
    stringAttribute("langfuse.observation.type", "GENERATION"),
    stringAttribute("langfuse.observation.name", observation.operation),
    stringAttribute("langfuse.trace.name", "DentoBot AI"),
    stringAttribute(
      "gen_ai.system",
      observation.provider === "gemini" ? "Google Gemini" : "OpenAI",
    ),
    stringAttribute("gen_ai.request.model", observation.model),
    stringAttribute(
      "gen_ai.operation.name",
      observation.operation === "transcription" ? "transcription" : "chat",
    ),
    stringAttribute("dentobot.function", context.functionName),
    stringAttribute("dentobot.stage", context.stage),
    stringAttribute("dentobot.input_kind", context.inputKind),
    stringAttribute("dentobot.status", observation.status),
    stringAttribute(
      "gen_ai.request.id",
      safeRequestId(observation.requestId),
    ),
    stringAttribute("dentobot.error_code", errorCode),
    stringAttribute("dentobot.tenant_ref", tenantRef),
    stringAttribute("dentobot.correlation_ref", correlationRef),
    intAttribute("gen_ai.usage.input_tokens", observation.inputTokens),
    intAttribute("gen_ai.usage.output_tokens", observation.outputTokens),
    intAttribute("gen_ai.usage.total_tokens", observation.totalTokens),
  ].filter((value): value is OtelAttribute => value !== null);
  const span = {
    traceId: traceId.slice(0, 32),
    spanId,
    name: `dentobot.ai.${observation.operation}`,
    kind: 1,
    startTimeUnixNano: toUnixNano(start),
    endTimeUnixNano: toUnixNano(now),
    attributes,
    status: observation.status === "error" ? { code: 2 } : { code: 1 },
  };
  const payload = {
    resourceSpans: [{
      resource: {
        attributes: [
          stringAttribute("service.name", "dentobot-telegram-bot"),
          stringAttribute("deployment.environment", environment()),
          stringAttribute("service.version", release()),
        ].filter((value): value is OtelAttribute => value !== null),
      },
      scopeSpans: [{
        scope: { name: "dentobot-observability", version: "1.0.0" },
        spans: [span],
      }],
    }],
  };

  let authorization: string;
  try {
    authorization = `Basic ${btoa(`${publicKey}:${secretKey}`)}`;
  } catch {
    telemetryFailure("langfuse", "invalid_credentials_encoding");
    return;
  }
  await postTelemetry(
    "langfuse",
    `${langfuseBaseUrl()}/api/public/otel/v1/traces`,
    {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
        "x-langfuse-ingestion-version": "4",
      },
      body: JSON.stringify(payload),
    },
  );
}
