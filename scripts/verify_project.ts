/**
 * Verificación integral de solo lectura del proyecto.
 * No inserta, actualiza ni elimina datos.
 * Uso: deno run --allow-read=.env --allow-net scripts/verify_project.ts
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';

const env = parse(await Deno.readTextFile('.env'));
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const errores: string[] = [];
const { data: dentistas, error: dentistasError } = await supabase
  .from('dentistas')
  .select('id, nombre');
if (dentistasError) throw dentistasError;

const { data: servicios, error: serviciosError } = await supabase
  .from('catalogo_servicios')
  .select('id, dentista_id, codigo, origen_catalogo, activo');
if (serviciosError) throw serviciosError;

const tenantIds = new Set((dentistas || []).map((dentista) => dentista.id));
const tenantServiceIds = new Set<string>();
for (const dentista of dentistas || []) {
  const propios = (servicios || []).filter((servicio) => servicio.dentista_id === dentista.id);
  const oficialesActivos = propios.filter(
    (servicio) => servicio.origen_catalogo === 'oficial' && servicio.activo,
  );
  if (oficialesActivos.length !== 116) {
    errores.push(`${dentista.nombre}: esperaba 116 servicios oficiales activos y encontró ${oficialesActivos.length}.`);
  }
  for (const servicio of propios) {
    if (tenantServiceIds.has(servicio.id)) {
      errores.push(`El servicio ${servicio.id} pertenece a más de un tenant.`);
    }
    tenantServiceIds.add(servicio.id);
  }
}

for (const servicio of servicios || []) {
  if (servicio.dentista_id !== null && !tenantIds.has(servicio.dentista_id)) {
    errores.push(`El servicio ${servicio.id} apunta a un dentista inexistente.`);
  }
}

const { data: metricas, error: metricasError } = await supabase.rpc('obtener_metricas_ia', {
  p_desde: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
  p_hasta: new Date().toISOString(),
  p_dentista_id: null,
});
if (metricasError) errores.push(`Métricas IA: ${metricasError.message}`);

console.log(JSON.stringify({
  ok: errores.length === 0,
  dentistas: dentistas?.length || 0,
  servicios_totales: servicios?.length || 0,
  servicios_tenant: tenantServiceIds.size,
  metricas_ia_disponibles: !metricasError,
  modelos_con_actividad_30_dias: ((metricas || []) as Array<{ modelo: string | null }>).map((fila) => fila.modelo),
  errores,
}, null, 2));

if (errores.length > 0) Deno.exit(1);
