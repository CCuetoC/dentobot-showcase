import {
  assertEquals,
  assertStringIncludes,
  assertThrows,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  buildGeminiGenerateContentRequest,
  geminiGenerateContentEndpoint,
  normalizeGeminiAudioMimeType,
  parseGeminiGenerateContentResponse,
} from "../supabase/functions/telegram-bot/services/gemini-generate-content.ts";
import {
  ClinicalExtractionSchemaError,
  validarExtraccionClinica,
} from "../supabase/functions/telegram-bot/services/clinical-validator.ts";

Deno.test("usa GenerateContent en la API estable v1 y no Interactions/beta", () => {
  assertEquals(
    geminiGenerateContentEndpoint("gemini-3.8-flash"),
    "https://generativelanguage.googleapis.com/v1/models/gemini-3.8-flash:generateContent",
  );
  assertThrows(
    () => geminiGenerateContentEndpoint("gemini/invalid"),
    Error,
    "GEMINI_MODEL_INVALID",
  );
});

Deno.test("construye salida JSON estructurada compatible con GenerateContent", () => {
  const request = buildGeminiGenerateContentRequest(
    "Instrucción de prueba",
    "Texto sintético de prueba",
  );
  const systemInstruction = request.systemInstruction as {
    parts: { text: string }[];
  };
  assertEquals(systemInstruction.parts[0].text, "Instrucción de prueba");
  const contents = request.contents as {
    role: string;
    parts: { text: string }[];
  }[];
  assertEquals(contents[0].role, "user");
  assertEquals(contents[0].parts[0].text, "Texto sintético de prueba");

  const generationConfig = request.generationConfig as Record<string, unknown>;
  const responseFormat = generationConfig.responseFormat as Record<
    string,
    unknown
  >;
  const textFormat = responseFormat.text as Record<string, unknown>;
  assertEquals(textFormat.mimeType, "APPLICATION_JSON");
  const schema = textFormat.schema as Record<string, unknown>;
  assertEquals(schema.additionalProperties, false);
  assertStringIncludes(JSON.stringify(schema), "confianza_extraccion");
  assertStringIncludes(JSON.stringify(schema), "pieza_dental");
});

Deno.test("codifica audio inline con MIME permitido y conserva sus bytes", () => {
  const audioBytes = new Uint8Array([0, 1, 127, 128, 255]);
  const request = buildGeminiGenerateContentRequest("Sistema", {
    text: "Analiza el audio adjunto.",
    audioBytes,
    mimeType: "audio/ogg",
  });
  const contents = request.contents as {
    parts: Array<
      { text?: string; inlineData?: { mimeType: string; data: string } }
    >;
  }[];
  const [textPart, audioPart] = contents[0].parts;
  assertEquals(textPart.text, "Analiza el audio adjunto.");
  assertEquals(audioPart.inlineData?.mimeType, "audio/ogg");
  assertEquals(
    [...atob(audioPart.inlineData?.data ?? "")].map((character) =>
      character.charCodeAt(0)
    ),
    [...audioBytes],
  );
  assertEquals(normalizeGeminiAudioMimeType("audio/x-wav"), "audio/wav");
  assertEquals(
    normalizeGeminiAudioMimeType(undefined, "voice.oga"),
    "audio/ogg",
  );
  assertThrows(
    () => normalizeGeminiAudioMimeType("application/octet-stream", "clip.bin"),
    Error,
    "GEMINI_AUDIO_UNSUPPORTED_FORMAT",
  );
});

Deno.test("extrae el DTO, request id y tokens de GenerateContent", () => {
  const response = parseGeminiGenerateContentResponse({
    responseId: "response-test-id",
    candidates: [{
      content: { parts: [{ text: '{"paciente":null,"items":[]}' }] },
      finishReason: "STOP",
    }],
    usageMetadata: {
      promptTokenCount: 31,
      candidatesTokenCount: 12,
      totalTokenCount: 43,
    },
  });
  assertEquals(response.requestId, "response-test-id");
  assertEquals(response.content, '{"paciente":null,"items":[]}');
  assertEquals(response.inputTokens, 31);
  assertEquals(response.outputTokens, 12);
  assertEquals(response.totalTokens, 43);
});

Deno.test("maneja respuestas vacías, incompletas y request id en header", () => {
  assertThrows(
    () =>
      parseGeminiGenerateContentResponse({
        candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [] } }],
      }),
    Error,
    "GEMINI_GENERATE_CONTENT_INCOMPLETE",
  );
  assertThrows(
    () => parseGeminiGenerateContentResponse({ candidates: [] }),
    Error,
    "GEMINI_GENERATE_CONTENT_EMPTY_CONTENT",
  );
  const response = parseGeminiGenerateContentResponse({
    candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
  }, "google-request-id");
  assertEquals(response.requestId, "google-request-id");
});

Deno.test("valida DTO de Gemini con el mismo contrato clínico de negocio", () => {
  const result = validarExtraccionClinica({
    paciente: null,
    items: [{
      servicio_detectado: "Profilaxis",
      pieza_dental: null,
      cantidad: 1,
    }],
    descuento_porcentaje: 0,
    confianza_extraccion: 0.9,
  }, "gemini");
  assertEquals(result.items[0].servicio_detectado, "Profilaxis");
  assertThrows(
    () => validarExtraccionClinica({ ...result, items: [] }, "gemini"),
    ClinicalExtractionSchemaError,
    "GEMINI_EXTRACTION_INVALID_SCHEMA",
  );
});
