/**
 * Sincroniza Usage/Costs agregados de OpenAI.
 * Uso administrativo: requiere OPENAI_ADMIN_KEY y no se ejecuta desde Telegram.
 * No imprime ni persiste la clave.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';

async function readLocalEnv(): Promise<Record<string, string>> {
  try {
    return parse(await Deno.readTextFile('.env'));
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return {};
    throw error;
  }
}

const localEnv = await readLocalEnv();

function configuredValue(name: string): string | undefined {
  try {
    const processValue = Deno.env.get(name)?.trim();
    if (processValue) return processValue;
  } catch {
    // El uso local puede ejecutarse solo con permiso de lectura de .env.
  }
  const fileValue = localEnv[name]?.trim();
  return fileValue || undefined;
}

const adminKey = configuredValue('OPENAI_ADMIN_KEY');
const supabaseUrl = configuredValue('SUPABASE_URL');
const serviceRoleKey = configuredValue('SUPABASE_SERVICE_ROLE_KEY');
if (!adminKey) throw new Error('Falta OPENAI_ADMIN_KEY');
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false },
});

interface OpenAIPage<T> {
  data?: T[];
  has_more?: boolean;
  next_page?: string | null;
}

interface UsageResult {
  model?: string | null;
  project_id?: string | null;
  num_model_requests?: number;
  input_tokens?: number;
  output_tokens?: number;
  seconds?: number;
}

interface CostResult {
  line_item?: string | null;
  project_id?: string | null;
  amount?: {
    value?: number;
    currency?: string;
  };
}

interface UsageBucket<T> {
  start_time: number;
  end_time: number;
  results?: T[];
}

function diasASincronizar(): number {
  const valor = Deno.args[0] || '30';
  const dias = Number(valor);
  if (!Number.isInteger(dias) || dias < 1 || dias > 180) {
    throw new Error('El número de días debe ser un entero entre 1 y 180');
  }
  return dias;
}

const dias = diasASincronizar();
const ahora = new Date();
const fin = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate() + 1));
const inicio = new Date(fin);
inicio.setUTCDate(inicio.getUTCDate() - dias);
const startTime = Math.floor(inicio.getTime() / 1000);
const endTime = Math.floor(fin.getTime() / 1000);

async function openaiGet<T>(path: string, params: URLSearchParams): Promise<OpenAIPage<T>> {
  const response = await fetch(`https://api.openai.com${path}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${adminKey}` },
  });
  if (!response.ok) throw new Error(`OpenAI Usage API ${response.status}: ${await response.text()}`);
  return await response.json() as OpenAIPage<T>;
}

async function* openaiPages<T>(path: string, params: URLSearchParams): AsyncGenerator<OpenAIPage<T>> {
  let nextPage: string | null = null;
  const seenPages = new Set<string>();

  do {
    const pageParams = new URLSearchParams(params);
    if (nextPage) pageParams.set('page', nextPage);
    const response = await openaiGet<T>(path, pageParams);
    yield response;

    nextPage = response.has_more ? response.next_page || null : null;
    if (nextPage) {
      if (seenPages.has(nextPage)) throw new Error('OpenAI devolvió un cursor de paginación repetido');
      seenPages.add(nextPage);
    }
  } while (nextPage);
}

async function guardar(fila: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.from('openai_usage_daily').upsert(fila, {
    onConflict: 'fecha_inicio,fecha_fin,modelo,tipo_metrica,proyecto_openai',
  });
  if (error) throw error;
}

const completionsParams = new URLSearchParams({
  start_time: String(startTime),
  end_time: String(endTime),
  bucket_width: '1d',
  limit: '31',
});
completionsParams.append('group_by[]', 'model');
completionsParams.append('group_by[]', 'project_id');
for await (const completions of openaiPages<UsageBucket<UsageResult>>(
  '/v1/organization/usage/completions',
  completionsParams,
)) {
  for (const bucket of completions.data || []) {
    for (const result of bucket.results || []) {
      await guardar({
        fecha_inicio: new Date(bucket.start_time * 1000).toISOString(),
        fecha_fin: new Date(bucket.end_time * 1000).toISOString(),
        modelo: result.model,
        tipo_metrica: 'completions',
        proyecto_openai: result.project_id,
        solicitudes: result.num_model_requests || 0,
        tokens_entrada: result.input_tokens || 0,
        tokens_salida: result.output_tokens || 0,
        sincronizado_at: new Date().toISOString(),
      });
    }
  }
}

const audioParams = new URLSearchParams({
  start_time: String(startTime),
  end_time: String(endTime),
  bucket_width: '1d',
  limit: '31',
});
audioParams.append('group_by[]', 'model');
audioParams.append('group_by[]', 'project_id');
for await (const audio of openaiPages<UsageBucket<UsageResult>>(
  '/v1/organization/usage/audio_transcriptions',
  audioParams,
)) {
  for (const bucket of audio.data || []) {
    for (const result of bucket.results || []) {
      await guardar({
        fecha_inicio: new Date(bucket.start_time * 1000).toISOString(),
        fecha_fin: new Date(bucket.end_time * 1000).toISOString(),
        modelo: result.model,
        tipo_metrica: 'audio_transcriptions',
        proyecto_openai: result.project_id,
        solicitudes: result.num_model_requests || 0,
        segundos_audio: result.seconds || 0,
        sincronizado_at: new Date().toISOString(),
      });
    }
  }
}

const costsParams = new URLSearchParams({
  start_time: String(startTime),
  end_time: String(endTime),
  bucket_width: '1d',
  limit: '180',
});
costsParams.append('group_by[]', 'project_id');
costsParams.append('group_by[]', 'line_item');
for await (const costs of openaiPages<UsageBucket<CostResult>>(
  '/v1/organization/costs',
  costsParams,
)) {
  for (const bucket of costs.data || []) {
    for (const result of bucket.results || []) {
      const amount = result.amount?.value;
      const currency = typeof result.amount?.currency === 'string'
        ? result.amount.currency.toLowerCase()
        : null;
      if (typeof amount !== 'number' || !Number.isFinite(amount) || currency !== 'usd') {
        console.warn(JSON.stringify({
          level: 'warn',
          event: 'openai_cost_skipped',
          reason: 'missing_or_unsupported_cost_amount',
          currency,
        }));
        continue;
      }

      await guardar({
        fecha_inicio: new Date(bucket.start_time * 1000).toISOString(),
        fecha_fin: new Date(bucket.end_time * 1000).toISOString(),
        modelo: result.line_item,
        tipo_metrica: 'costs',
        proyecto_openai: result.project_id,
        moneda: currency,
        costo_usd: amount,
        sincronizado_at: new Date().toISOString(),
      });
    }
  }
}

console.log(JSON.stringify({ ok: true, dias, desde: inicio.toISOString(), hasta: fin.toISOString() }));
