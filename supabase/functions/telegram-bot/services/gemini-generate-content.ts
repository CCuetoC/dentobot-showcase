export const GEMINI_API_BASE_URL =
  "https://generativelanguage.googleapis.com/v1";

const SUPPORTED_AUDIO_MIME_TYPES = new Set([
  "audio/wav",
  "audio/mp3",
  "audio/aiff",
  "audio/aac",
  "audio/ogg",
  "audio/flac",
  "audio/mpeg",
  "audio/m4a",
  "audio/l16",
  "audio/opus",
  "audio/alaw",
  "audio/mulaw",
  "audio/webm",
]);

const CLINICAL_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    paciente: { type: ["string", "null"] },
    items: {
      type: "array",
      minItems: 1,
      maxItems: 10,
      items: {
        type: "object",
        properties: {
          servicio_detectado: { type: "string" },
          pieza_dental: { type: ["string", "null"] },
          cantidad: { type: "integer", minimum: 1 },
        },
        required: ["servicio_detectado", "pieza_dental", "cantidad"],
        additionalProperties: false,
      },
    },
    descuento_porcentaje: { type: "number", minimum: 0, maximum: 100 },
    confianza_extraccion: { type: "number", minimum: 0, maximum: 1 },
  },
  required: [
    "paciente",
    "items",
    "descuento_porcentaje",
    "confianza_extraccion",
  ],
  additionalProperties: false,
} as const;

export interface GeminiAudioInput {
  text: string;
  audioBytes: Uint8Array;
  mimeType: string;
}

export interface GeminiGenerateContentResult {
  content: string;
  requestId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export function geminiGenerateContentEndpoint(model: string): string {
  const safeModel = model.trim();
  if (!/^[a-z0-9][a-z0-9.-]{0,127}$/iu.test(safeModel)) {
    throw new Error("GEMINI_MODEL_INVALID");
  }
  return `${GEMINI_API_BASE_URL}/models/${
    encodeURIComponent(safeModel)
  }:generateContent`;
}

export function normalizeGeminiAudioMimeType(
  mimeType: string | null | undefined,
  filePath = "",
): string {
  const normalized = mimeType?.split(";", 1)[0]?.trim().toLowerCase() || "";
  const aliases: Record<string, string> = {
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
    "audio/mpga": "audio/mpeg",
    "audio/x-m4a": "audio/m4a",
  };
  const canonical = aliases[normalized] || normalized;
  if (SUPPORTED_AUDIO_MIME_TYPES.has(canonical)) return canonical;

  const extension = filePath.split(/[?#]/u, 1)[0].split(".").pop()
    ?.toLowerCase();
  const byExtension: Record<string, string> = {
    oga: "audio/ogg",
    ogg: "audio/ogg",
    opus: "audio/opus",
    mp3: "audio/mp3",
    mpga: "audio/mpeg",
    wav: "audio/wav",
    aiff: "audio/aiff",
    aif: "audio/aiff",
    aac: "audio/aac",
    flac: "audio/flac",
    m4a: "audio/m4a",
    webm: "audio/webm",
  };
  const inferred = extension ? byExtension[extension] : undefined;
  if (inferred) return inferred;

  throw new Error("GEMINI_AUDIO_UNSUPPORTED_FORMAT");
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary);
}

export function buildGeminiGenerateContentRequest(
  systemInstruction: string,
  input: string | GeminiAudioInput,
): Record<string, unknown> {
  const userParts = typeof input === "string" ? [{ text: input }] : [
    { text: input.text },
    {
      inlineData: {
        mimeType: normalizeGeminiAudioMimeType(input.mimeType),
        data: encodeBase64(input.audioBytes),
      },
    },
  ];

  return {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: "user", parts: userParts }],
    generationConfig: {
      responseFormat: {
        text: {
          mimeType: "APPLICATION_JSON",
          schema: CLINICAL_EXTRACTION_SCHEMA,
        },
      },
    },
  };
}

function tokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function parseGeminiGenerateContentResponse(
  raw: unknown,
  requestIdHeader: string | null = null,
): GeminiGenerateContentResult {
  if (!isRecord(raw)) {
    throw new Error("GEMINI_GENERATE_CONTENT_INVALID_RESPONSE");
  }

  const candidates = Array.isArray(raw.candidates) ? raw.candidates : [];
  const candidate = isRecord(candidates[0]) ? candidates[0] : null;
  const finishReason = candidate?.finishReason;
  if (finishReason === "MAX_TOKENS") {
    throw new Error("GEMINI_GENERATE_CONTENT_INCOMPLETE");
  }

  const content = isRecord(candidate?.content) ? candidate.content : null;
  const parts = Array.isArray(content?.parts) ? content.parts : [];
  const text = parts.flatMap((part) =>
    isRecord(part) && typeof part.text === "string" ? [part.text] : []
  ).join("").trim();
  if (!text) throw new Error("GEMINI_GENERATE_CONTENT_EMPTY_CONTENT");

  const usage = isRecord(raw.usageMetadata) ? raw.usageMetadata : {};
  return {
    content: text,
    requestId: typeof raw.responseId === "string"
      ? raw.responseId
      : requestIdHeader,
    inputTokens: tokenCount(usage.promptTokenCount),
    outputTokens: tokenCount(usage.candidatesTokenCount),
    totalTokens: tokenCount(usage.totalTokenCount),
  };
}
