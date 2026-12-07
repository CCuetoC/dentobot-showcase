import { config } from '../config.ts';
import type { AiExtractionProvider } from '../config.ts';
import {
  ExtraccionClinicaDTO,
  ResultadoExtraccionIA,
  ResultadoTranscripcionIA,
  UsoModeloIA,
} from '../types/clinical.types.ts';
import { ClinicalExtractionSchemaError, validarExtraccionClinica } from './clinical-validator.ts';
import { fetchConTimeout } from '../utils/fetch-timeout.ts';
import { buildClinicalSystemPrompt } from './clinical-prompt.ts';
import {
  buildGeminiGenerateContentRequest,
  geminiGenerateContentEndpoint,
  parseGeminiGenerateContentResponse,
  type GeminiAudioInput,
} from './gemini-generate-content.ts';
import {
  captureSentryException,
  errorCodeFromUnknown,
  recordLangfuseGeneration,
  type ObservabilityContext,
} from '../../_shared/observability.ts';

type ClinicalOperation = 'extraction' | 'correction';

interface ClinicalProviderConfig {
  provider: AiExtractionProvider;
  apiKey: string;
  endpoint: string;
  model: string;
}

interface ClinicalGenerationResult {
  content: string;
  requestId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

function providerErrorPrefix(provider: AiExtractionProvider, operation: ClinicalOperation): string {
  return `${provider.toUpperCase()}_${operation.toUpperCase()}`;
}

function optionalTokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

async function requestClinicalGeneration(
  provider: ClinicalProviderConfig,
  operation: ClinicalOperation,
  systemPrompt: string,
  userPrompt: string | GeminiAudioInput,
): Promise<ClinicalGenerationResult> {
  const prefix = providerErrorPrefix(provider.provider, operation);
  const isGemini = provider.provider === 'gemini';
  if (!isGemini && typeof userPrompt !== 'string') {
    throw new Error(`${prefix}_INVALID_INPUT`);
  }
  const response = await fetchConTimeout(
    provider.endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(isGemini
          ? { 'x-goog-api-key': provider.apiKey }
          : { Authorization: `Bearer ${provider.apiKey}` }),
      },
      body: JSON.stringify(isGemini
        ? buildGeminiGenerateContentRequest(systemPrompt, userPrompt)
        : {
          model: provider.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
        }),
    },
    config.openaiTimeoutMs,
    `${prefix}_TIMEOUT`,
  );
  if (!response.ok) throw new Error(`${prefix}_HTTP_${response.status}`);

  let data: Record<string, unknown>;
  try {
    const parsed: unknown = await response.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('invalid provider response');
    }
    data = parsed as Record<string, unknown>;
  } catch {
    throw new Error(`${prefix}_INVALID_RESPONSE`);
  }

  if (isGemini) {
    try {
      return parseGeminiGenerateContentResponse(data, response.headers.get('x-goog-request-id'));
    } catch (error) {
      if (error instanceof Error && error.message === 'GEMINI_GENERATE_CONTENT_EMPTY_CONTENT') {
        throw new Error(`${prefix}_EMPTY_CONTENT`);
      }
      if (error instanceof Error && error.message === 'GEMINI_GENERATE_CONTENT_INCOMPLETE') {
        throw new Error(`${prefix}_INCOMPLETE`);
      }
      throw new Error(`${prefix}_INVALID_RESPONSE`);
    }
  }

  const choices = Array.isArray(data.choices) ? data.choices : [];
  const choice = choices[0] && typeof choices[0] === 'object'
    ? choices[0] as Record<string, unknown>
    : {};
  const message = choice.message && typeof choice.message === 'object'
    ? choice.message as Record<string, unknown>
    : {};
  const rawContent = message.content;
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    throw new Error(`${prefix}_EMPTY_CONTENT`);
  }
  const usage = data.usage && typeof data.usage === 'object'
    ? data.usage as Record<string, unknown>
    : {};
  return {
    content: rawContent.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim(),
    requestId: response.headers.get('x-request-id'),
    inputTokens: optionalTokenCount(usage.prompt_tokens ?? usage.input_tokens),
    outputTokens: optionalTokenCount(usage.completion_tokens ?? usage.output_tokens),
    totalTokens: optionalTokenCount(usage.total_tokens),
  };
}

function enqueueAiObservation(
  context: ObservabilityContext,
  observation: Parameters<typeof recordLangfuseGeneration>[1],
  error?: unknown,
): void {
  void recordLangfuseGeneration(context, observation).catch(() => undefined);
  if (error) {
    void captureSentryException(error, context).catch(() => undefined);
  }
}

function buildObservationContext(
  operation: 'transcription' | 'extraction' | 'correction',
  inputKind: 'audio' | 'text' | 'correction',
  context?: Partial<ObservabilityContext>,
  provider: AiExtractionProvider = 'openai',
): ObservabilityContext {
  return {
    ...context,
    functionName: 'telegram-bot',
    stage: context?.stage || `${provider}_${operation}`,
    inputKind,
  };
}

export class OpenAIService {
  private static getProviderConfig(): ClinicalProviderConfig {
    if (config.aiExtractionProvider === 'gemini') {
      return {
        provider: 'gemini',
        apiKey: config.geminiApiKey,
        endpoint: geminiGenerateContentEndpoint(config.aiExtractionModel),
        model: config.aiExtractionModel,
      };
    }
    return {
      provider: 'openai',
      apiKey: config.openaiApiKey,
      endpoint: 'https://api.openai.com/v1/chat/completions',
      model: config.aiExtractionModel,
    };
  }

  private static async generateClinicalDto(
    operation: ClinicalOperation,
    systemPrompt: string,
    userPrompt: string | GeminiAudioInput,
    inputKind: 'audio' | 'text' | 'correction',
    context?: Partial<ObservabilityContext>,
  ): Promise<ResultadoExtraccionIA> {
    const providerConfig = this.getProviderConfig();
    const { apiKey, model, provider } = providerConfig;
    const errorPrefix = providerErrorPrefix(provider, operation);
    if (!apiKey) throw new Error(`${errorPrefix}_NOT_CONFIGURED`);

    console.log(JSON.stringify({
      level: 'info',
      event: `ai_${operation}_started`,
      provider,
      model,
    }));

    const observationContext = buildObservationContext(operation, inputKind, context, provider);
    const startedAt = performance.now();
    let observed = false;
    let requestId: string | null = null;
    let usage: UsoModeloIA = {};
    const report = (status: 'success' | 'error', error?: unknown) => {
      if (observed) return;
      observed = true;
      enqueueAiObservation(observationContext, {
        provider,
        model,
        operation,
        status,
        durationMs: Math.round(performance.now() - startedAt),
        requestId,
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        totalTokens: usage.total_tokens,
        errorCode: error ? errorCodeFromUnknown(error) : undefined,
      }, error);
    };

    try {
      const generation = await requestClinicalGeneration(
        providerConfig,
        operation,
        systemPrompt,
        userPrompt,
      );
      requestId = generation.requestId;
      usage = {
        provider,
        request_id: requestId,
        input_tokens: generation.inputTokens,
        output_tokens: generation.outputTokens,
        total_tokens: generation.totalTokens,
      };

      let rawExtraction: unknown;
      try {
        rawExtraction = JSON.parse(generation.content);
      } catch {
        const invalidJsonError = new Error(`${errorPrefix}_INVALID_JSON`);
        report('error', invalidJsonError);
        throw invalidJsonError;
      }

      try {
        const extraction = validarExtraccionClinica(rawExtraction, provider);
        report('success');
        return { extraccion: extraction, uso: usage };
      } catch (error) {
        if (error instanceof ClinicalExtractionSchemaError) {
          report('error', error);
          throw error;
        }
        const invalidJsonError = new Error(`${errorPrefix}_INVALID_JSON`);
        report('error', invalidJsonError);
        throw invalidJsonError;
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith(`${provider.toUpperCase()}_`)) {
        console.error(JSON.stringify({
          level: 'error',
          event: `ai_${operation}_failed`,
          provider,
          model,
          error_code: error.message,
        }));
      }
      report('error', error);
      throw error;
    }
  }

  private static assertGeminiAudioProvider(): void {
    if (config.aiExtractionProvider !== 'gemini') {
      throw new Error('GEMINI_AUDIO_PROVIDER_NOT_CONFIGURED');
    }
  }

  /**
   * Transcribe un archivo de audio usando el modelo especializado de OpenAI.
   */
  static async transcribirAudio(
    audioBuffer: Uint8Array,
    fileName = 'audio.ogg',
    context?: Partial<ObservabilityContext>,
  ): Promise<ResultadoTranscripcionIA> {
    if (!config.openaiApiKey || config.openaiApiKey.includes('<OPENAI_API_KEY>')) {
      throw new Error('AUDIO_NOT_CONFIGURED: La transcripción de audio requiere OPENAI_API_KEY. Envía tu orden por texto mientras tanto.');
    }

    const observationContext = buildObservationContext('transcription', 'audio', context);
    const startedAt = performance.now();
    let observed = false;
    let requestId: string | null = null;
    const report = (
      status: 'success' | 'error',
      usage: ResultadoTranscripcionIA['uso'] = {},
      error?: unknown,
    ) => {
      if (observed) return;
      observed = true;
      const errorCode = error ? errorCodeFromUnknown(error) : undefined;
      enqueueAiObservation(observationContext, {
        provider: 'openai',
        model: config.openaiTranscriptionModel,
        operation: 'transcription',
        status,
        durationMs: Math.round(performance.now() - startedAt),
        requestId,
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        totalTokens: usage.total_tokens,
        errorCode,
      }, error);
    };

    try {
      const formData = new FormData();
      const audioBytes = new Uint8Array(audioBuffer).slice();
      const blob = new Blob([audioBytes.buffer as ArrayBuffer], { type: 'audio/ogg' });
      formData.append('file', blob, fileName);
      formData.append('model', config.openaiTranscriptionModel);
      formData.append('language', 'es');

      const response = await fetchConTimeout('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.openaiApiKey}`,
        },
        body: formData,
      }, config.openaiTimeoutMs, 'OPENAI_TRANSCRIPTION_TIMEOUT');
      requestId = response.headers.get('x-request-id');

      if (!response.ok) {
        const error = new Error(`OPENAI_TRANSCRIPTION_HTTP_${response.status}`);
        console.error(JSON.stringify({
          level: 'error',
          event: 'openai_audio_transcription_failed',
          model: config.openaiTranscriptionModel,
          status: response.status,
          request_id: requestId,
        }));
        report('error', { request_id: requestId }, error);
        throw error;
      }

      const data = await response.json();
      const uso = {
        request_id: requestId,
        input_tokens: data.usage?.input_tokens ?? null,
        output_tokens: data.usage?.output_tokens ?? null,
        total_tokens: data.usage?.total_tokens ?? null,
      };
      report('success', uso);
      return { texto: data.text || '', uso };
    } catch (error) {
      report('error', { request_id: requestId }, error);
      throw error;
    }
  }

  /**
   * Extrae el DTO estructurado con el proveedor clínico configurado.
   */
  static async extraerEntidadesClinicas(
    texto: string,
    catalogoNombres: string[] = [],
    context?: Partial<ObservabilityContext>,
  ): Promise<ResultadoExtraccionIA> {
    return this.generateClinicalDto(
      'extraction',
      buildClinicalSystemPrompt(catalogoNombres),
      `Orden del odontólogo:\n"${texto}"`,
      context?.inputKind || 'text',
      context,
    );
  }

  static async extraerEntidadesClinicasDesdeAudio(
    audioBytes: Uint8Array,
    mimeType: string,
    catalogoNombres: string[] = [],
    context?: Partial<ObservabilityContext>,
  ): Promise<ResultadoExtraccionIA> {
    this.assertGeminiAudioProvider();
    return this.generateClinicalDto(
      'extraction',
      buildClinicalSystemPrompt(catalogoNombres),
      {
        text: 'Analiza directamente el audio adjunto como una orden odontológica hablada. Extrae los datos al DTO JSON solicitado. No devuelvas una transcripción ni agregues información que no se escuche.',
        audioBytes,
        mimeType,
      },
      'audio',
      context,
    );
  }

  /**
   * Reprocesa una cotización previa incorporando una corrección del dentista
   */
  static async corregirExtraccionClinica(
    extraccionAnterior: ExtraccionClinicaDTO,
    instruccionCorreccion: string,
    catalogoNombres: string[] = [],
    context?: Partial<ObservabilityContext>,
  ): Promise<ResultadoExtraccionIA> {
    const promptEdicion = `${buildClinicalSystemPrompt(catalogoNombres)}

CONTEXTO DE EDICIÓN:
El odontólogo está corrigiendo una cotización existente.
JSON anterior: ${JSON.stringify(extraccionAnterior)}

Aplica únicamente la modificación solicitada por el odontólogo manteniendo intactos todos los demás datos.`;
    return this.generateClinicalDto(
      'correction',
      promptEdicion,
      `Corrección solicitada:\n"${instruccionCorreccion}"`,
      'correction',
      context,
    );
  }

  static async corregirExtraccionClinicaDesdeAudio(
    extraccionAnterior: ExtraccionClinicaDTO,
    audioBytes: Uint8Array,
    mimeType: string,
    catalogoNombres: string[] = [],
    context?: Partial<ObservabilityContext>,
  ): Promise<ResultadoExtraccionIA> {
    this.assertGeminiAudioProvider();
    const promptEdicion = `${buildClinicalSystemPrompt(catalogoNombres)}

CONTEXTO DE EDICIÓN:
El odontólogo está corrigiendo una cotización existente.
JSON anterior: ${JSON.stringify(extraccionAnterior)}

Aplica únicamente la modificación solicitada en el audio, manteniendo intactos todos los demás datos.`;
    return this.generateClinicalDto(
      'correction',
      promptEdicion,
      {
        text: 'Escucha el audio adjunto como una instrucción de corrección de la cotización existente. Devuelve únicamente el DTO JSON corregido y conserva los datos que no se solicite cambiar.',
        audioBytes,
        mimeType,
      },
      'correction',
      context,
    );
  }
}
