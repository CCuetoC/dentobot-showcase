/**
 * Prueba sintética del contrato clínico estable de Gemini 3.8.
 * Lee la clave desde .env y no imprime audio, respuesta ni datos del paciente.
 */
import {
  buildGeminiGenerateContentRequest,
  geminiGenerateContentEndpoint,
  parseGeminiGenerateContentResponse,
} from "../supabase/functions/telegram-bot/services/gemini-generate-content.ts";
import { buildClinicalSystemPrompt } from "../supabase/functions/telegram-bot/services/clinical-prompt.ts";
import { validarExtraccionClinica } from "../supabase/functions/telegram-bot/services/clinical-validator.ts";
import { PricingService } from "../supabase/functions/telegram-bot/services/pricing.service.ts";
import { CatalogoServicioRow } from "../supabase/functions/telegram-bot/types/database.types.ts";

function readEnvValue(contents: string, key: string): string {
  const line = contents.split(/\r?\n/u).find((entry) =>
    entry.startsWith(`${key}=`)
  );
  return (line?.slice(key.length + 1) ?? "").trim().replace(
    /^['"]|['"]$/gu,
    "",
  );
}

const model = "gemini-3.8-flash";
const envFile = await Deno.readTextFile(".env");
const apiKey = readEnvValue(envFile, "GEMINI_API_KEY");
if (!apiKey) throw new Error("GEMINI_API_KEY no encontrada en .env");

const audioMode = Deno.args.includes("--audio");
const catalogo: CatalogoServicioRow[] = audioMode
  ? [
    {
      id: "synthetic-audio-profilaxis",
      codigo: "TEST_AUDIO_PROFILAXIS",
      nombre_servicio: "Profilaxis",
      categoria: "Prevencion",
      costo_insumos_base: 0,
      costo_fijo_sillon: 0,
      margen_ganancia_sugerido: 0,
      precio_venta_base: 50,
      activo: true,
      created_at: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "synthetic-audio-resina",
      codigo: "TEST_AUDIO_RESINA",
      nombre_servicio: "Resina Simple",
      categoria: "Operatoria",
      costo_insumos_base: 0,
      costo_fijo_sillon: 0,
      margen_ganancia_sugerido: 0,
      precio_venta_base: 50,
      activo: true,
      created_at: "2026-01-01T00:00:00.000Z",
    },
  ]
  : [
    {
      id: "synthetic-profilaxis",
      codigo: "TEST_PROFILAXIS",
      nombre_servicio: "Profilaxis Dental Completa",
      categoria: "Prevencion",
      costo_insumos_base: 0,
      costo_fijo_sillon: 0,
      margen_ganancia_sugerido: 0,
      precio_venta_base: 80,
      activo: true,
      created_at: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "synthetic-resina-1s",
      codigo: "TEST_RESINA_1S",
      nombre_servicio: "Resina Simple (1 Superficie)",
      categoria: "Operatoria",
      costo_insumos_base: 0,
      costo_fijo_sillon: 0,
      margen_ganancia_sugerido: 0,
      precio_venta_base: 120,
      activo: true,
      created_at: "2026-01-01T00:00:00.000Z",
    },
  ];
const nombresCatalogo = catalogo.map((servicio) => servicio.nombre_servicio);
let fixtureBytes: number | null = null;
let input: string | { text: string; audioBytes: Uint8Array; mimeType: string };
if (audioMode) {
  const audioBytes = await Deno.readFile("audio_prueba_cotizacion.ogg");
  fixtureBytes = audioBytes.length;
  input = {
    text:
      "Analiza directamente el audio de prueba como orden odontológica. Devuelve solo el DTO clínico JSON; no escribas una transcripción.",
    audioBytes,
    mimeType: "audio/ogg",
  };
} else {
  input =
    'Orden del odontólogo: "Para la paciente ficticia Prueba Demo, una profilaxis dental completa y una resina simple de una superficie en la pieza 24. Sin descuento".';
}

const response = await fetch(geminiGenerateContentEndpoint(model), {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-goog-api-key": apiKey,
  },
  body: JSON.stringify(
    buildGeminiGenerateContentRequest(
      buildClinicalSystemPrompt(nombresCatalogo),
      input,
    ),
  ),
  signal: AbortSignal.timeout(30_000),
});
if (!response.ok) {
  const errorPayload = await response.json().catch(() => ({})) as {
    error?: { status?: unknown };
  };
  const providerCode = typeof errorPayload.error?.status === "string" &&
      /^[A-Z0-9_]+$/u.test(errorPayload.error.status)
    ? ` ${errorPayload.error.status}`
    : "";
  throw new Error(
    `Gemini GenerateContent respondió HTTP ${response.status}${providerCode}`,
  );
}

const result = parseGeminiGenerateContentResponse(
  await response.json(),
  response.headers.get("x-goog-request-id"),
);
let rawExtraction: unknown;
try {
  rawExtraction = JSON.parse(result.content);
} catch {
  throw new Error("Gemini devolvió una respuesta que no es JSON válido");
}
const extraction = validarExtraccionClinica(rawExtraction, "gemini");
const cotizacion = PricingService.calcularCotizacion(extraction, catalogo);
if (audioMode) {
  const catalogoPorId = new Map(
    catalogo.map((servicio) => [servicio.id, servicio]),
  );
  const subtotalEsperado = cotizacion.items.reduce((subtotal, item) => {
    const servicio = item.servicio_id
      ? catalogoPorId.get(item.servicio_id)
      : undefined;
    if (!servicio) {
      throw new Error(
        "El motor calculó un servicio fuera del catálogo sintético",
      );
    }
    return subtotal + servicio.precio_venta_base * item.cantidad;
  }, 0);
  const descuentoEsperado =
    Math.round(subtotalEsperado * cotizacion.descuento_porcentaje) / 100;
  const totalEsperado =
    Math.round((subtotalEsperado - descuentoEsperado) * 100) / 100;
  if (
    cotizacion.subtotal_bruto !== subtotalEsperado ||
    cotizacion.total_neto !== totalEsperado
  ) {
    throw new Error(
      "El cálculo determinista no coincide con el catálogo sintético",
    );
  }
} else {
  const idsEsperados = ["synthetic-profilaxis", "synthetic-resina-1s"];
  const idsCalculados = cotizacion.items.map((item) => item.servicio_id).sort();
  if (
    extraction.items.length !== 2 ||
    idsCalculados.join(",") !== idsEsperados.sort().join(",") ||
    cotizacion.total_neto !== 200 ||
    cotizacion.descuento_porcentaje !== 0 ||
    cotizacion.items.find((item) => item.servicio_id === "synthetic-resina-1s")
        ?.pieza_dental !== "24"
  ) {
    throw new Error(
      "Gemini no pasó la extracción/cotización esperada del escenario sintético",
    );
  }
}

console.log(JSON.stringify({
  ok: true,
  provider: "gemini",
  model,
  api_version: "v1",
  method: "generateContent",
  status: response.status,
  input_mode: audioMode ? "audio_inline" : "text",
  transcription_provider: "not_used",
  fixture_bytes: fixtureBytes,
  items: cotizacion.items.length,
  catalog_matches: true,
  tooth_assignment: audioMode
    ? (extraction.items.some((item) => item.pieza_dental)
      ? "detected"
      : "not_detected")
    : "passed",
  deterministic_total_pen: cotizacion.total_neto,
  input_tokens: result.inputTokens,
  output_tokens: result.outputTokens,
  total_tokens: result.totalTokens,
  request_id_present: Boolean(result.requestId),
}));
