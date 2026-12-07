/**
 * Reporte local de métricas de IA desde Supabase.
 * Solo lectura; no llama a OpenAI ni modifica datos.
 * Uso: deno run --allow-read=.env --allow-net scripts/report_ai_metrics.ts [días]
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';

const env = parse(await Deno.readTextFile('.env'));
if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env');
}

const dias = Number(Deno.args[0] || 30);
if (!Number.isInteger(dias) || dias < 1 || dias > 365) {
  throw new Error('El número de días debe ser un entero entre 1 y 365');
}

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const hasta = new Date();
const desde = new Date(hasta.getTime() - dias * 24 * 60 * 60 * 1000);
const { data, error } = await supabase.rpc('obtener_metricas_ia', {
  p_desde: desde.toISOString(),
  p_hasta: hasta.toISOString(),
  p_dentista_id: null,
});

if (error) throw error;

const { data: eventos, error: eventosError } = await supabase
  .from('ai_usage_events')
  .select('modelo, total_tokens')
  .gte('created_at', desde.toISOString())
  .lt('created_at', hasta.toISOString())
  .eq('estado', 'completed')
  .not('total_tokens', 'is', null);

if (eventosError) throw eventosError;

const histogramas: Record<string, Record<string, number>> = {};
for (const evento of eventos || []) {
  const modelo = evento.modelo as string;
  const tokens = Number(evento.total_tokens);
  if (!Number.isFinite(tokens)) continue;
  const limiteInferior = Math.floor(tokens / 1000) * 1000;
  const etiqueta = limiteInferior >= 10000
    ? '10000+'
    : `${limiteInferior}-${limiteInferior + 999}`;
  histogramas[modelo] ??= {};
  histogramas[modelo][etiqueta] = (histogramas[modelo][etiqueta] || 0) + 1;
}

console.log(JSON.stringify({
  ok: true,
  desde: desde.toISOString(),
  hasta: hasta.toISOString(),
  métricas: data || [],
  histogramas_tokens: histogramas,
}, null, 2));
