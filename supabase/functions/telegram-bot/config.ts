/**
 * Validación y acceso centralizado a variables de entorno en Deno
 */

import { MAX_AUDIO_DURATION_SECONDS } from './utils/audio-limits.ts';

export type AiExtractionProvider = 'openai' | 'gemini';

function getAiExtractionProvider(): AiExtractionProvider {
  const value = (Deno.env.get('AI_EXTRACTION_PROVIDER') || 'openai').trim().toLowerCase();
  if (value === 'openai' || value === 'gemini') return value;
  throw new Error('AI_EXTRACTION_PROVIDER_INVALID');
}

const aiExtractionProvider = getAiExtractionProvider();

export interface AppConfig {
  telegramBotToken: string;
  telegramSecretToken: string;
  openaiApiKey: string;
  openaiTranscriptionModel: string;
  openaiTimeoutMs: number;
  aiExtractionProvider: AiExtractionProvider;
  aiExtractionModel: string;
  geminiApiKey: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  environment: string;
  maxAudioDurationSeconds: number;
  maxTextCharacters: number;
  maxTreatmentItems: number;
  miniAppUrl: string;
}

function getEnvVar(key: string, required = true): string {
  const value = Deno.env.get(key);
  if (!value && required) {
    throw new Error(`Variable de entorno requerida no encontrada: ${key}`);
  }
  return value || '';
}

export const config: AppConfig = {
  telegramBotToken: getEnvVar('TELEGRAM_BOT_TOKEN'),
  telegramSecretToken: Deno.env.get('TELEGRAM_SECRET_TOKEN') || '',
  openaiApiKey: getEnvVar('OPENAI_API_KEY', false),
  openaiTranscriptionModel: Deno.env.get('OPENAI_TRANSCRIPTION_MODEL') || 'gpt-transcribe',
  openaiTimeoutMs: Number(Deno.env.get('OPENAI_TIMEOUT_MS') || 30000),
  aiExtractionProvider,
  aiExtractionModel: Deno.env.get('AI_EXTRACTION_MODEL')?.trim() ||
    (aiExtractionProvider === 'gemini' ? 'gemini-3.8-flash' : 'gpt-5.6-luna'),
  geminiApiKey: getEnvVar('GEMINI_API_KEY', false),
  supabaseUrl: getEnvVar('SUPABASE_URL'),
  supabaseServiceRoleKey: getEnvVar('SUPABASE_SERVICE_ROLE_KEY'),
  environment: Deno.env.get('ENVIRONMENT') || 'production',
  maxAudioDurationSeconds: MAX_AUDIO_DURATION_SECONDS,
  maxTextCharacters: Number(Deno.env.get('MAX_TEXT_CHARACTERS') || 3000),
  maxTreatmentItems: Number(Deno.env.get('MAX_TREATMENT_ITEMS') || 10),
  miniAppUrl: Deno.env.get('MINI_APP_URL') || 'https://miniapp.example.com',
};
