/**
 * Verificación de solo lectura para el aislamiento multitenant.
 * No inserta, actualiza ni elimina datos.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';

const env = parse(await Deno.readTextFile('.env'));
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const { data: dentistas, error: dentistasError } = await supabase
  .from('dentistas')
  .select('id, nombre');
if (dentistasError) throw dentistasError;

const { data: servicios, error: serviciosError } = await supabase
  .from('catalogo_servicios')
  .select('id, dentista_id, origen_catalogo, activo');
if (serviciosError) throw serviciosError;

const tenantIds = new Set((dentistas || []).map((dentista) => dentista.id));
const tenantRows = (servicios || []).filter((servicio) => servicio.dentista_id !== null);
const idsTenantRows = new Set(tenantRows.map((servicio) => servicio.dentista_id));

const errores: string[] = [];
if (tenantRows.some((servicio) => !tenantIds.has(servicio.dentista_id))) {
  errores.push('Existe un servicio asociado a un dentista inexistente.');
}
for (const dentista of dentistas || []) {
  const propios = tenantRows.filter((servicio) => servicio.dentista_id === dentista.id);
  const oficialesActivos = propios.filter(
    (servicio) => servicio.origen_catalogo === 'oficial' && servicio.activo,
  );
  if (oficialesActivos.length !== 116) {
    errores.push(`${dentista.nombre}: esperaba 116 servicios oficiales activos y encontró ${oficialesActivos.length}.`);
  }
}

console.log(JSON.stringify({
  ok: errores.length === 0,
  dentistas: dentistas?.length || 0,
  tenants_con_catalogo: idsTenantRows.size,
  servicios_globales: (servicios || []).filter((servicio) => servicio.dentista_id === null).length,
  errores,
}, null, 2));

if (errores.length > 0) Deno.exit(1);
