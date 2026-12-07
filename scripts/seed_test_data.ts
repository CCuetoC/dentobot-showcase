/**
 * Genera cotizaciones simuladas para validar reportes y aislamiento tenant.
 * Por seguridad, solo escribe con --apply y siempre etiqueta los datos con seed_id.
 *
 * Ejemplos:
 *   deno run --allow-read=.env --allow-net scripts/seed_test_data.ts --dentista-id=UUID --n=20
 *   deno run --allow-read=.env --allow-net scripts/seed_test_data.ts --dentista-id=UUID --n=20 --apply
 *   deno run --allow-read=.env --allow-net scripts/seed_test_data.ts --seed-id=UUID --cleanup --apply
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';
import { redondearDinero } from '../supabase/functions/_shared/money.ts';

const args = new Set(Deno.args);
const valor = (nombre: string): string | null => {
  const prefijo = `--${nombre}=`;
  const argumento = Deno.args.find((item) => item.startsWith(prefijo));
  return argumento ? argumento.slice(prefijo.length) : null;
};

if (args.has('--help')) {
  console.log('Uso: --dentista-id=UUID --n=20 [--apply] | --seed-id=UUID --cleanup --apply');
  Deno.exit(0);
}

const env = parse(await Deno.readTextFile('.env'));
const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const aplicar = args.has('--apply');
const seedId = valor('seed-id') || crypto.randomUUID();

if (args.has('--cleanup')) {
  if (!valor('seed-id')) throw new Error('--cleanup requiere --seed-id=UUID');
  const { data, error } = await supabase
    .from('cotizaciones_tracker')
    .delete()
    .eq('datos_json->>simulado', 'true')
    .eq('datos_json->>seed_id', seedId)
    .select('id');
  if (error) throw error;
  console.log(JSON.stringify({ ok: true, accion: aplicar ? 'cleanup' : 'dry-run', seed_id: seedId, eliminables: data?.length || 0 }));
  if (!aplicar) console.log('Agrega --apply para eliminar los datos simulados.');
  Deno.exit(0);
}

const dentistaId = valor('dentista-id');
const cantidad = Number(valor('n') || 20);
if (!dentistaId) throw new Error('Falta --dentista-id=UUID');
if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 100) throw new Error('--n debe estar entre 1 y 100');

const { data: dentista, error: dentistaError } = await supabase
  .from('dentistas').select('id, nombre').eq('id', dentistaId).single();
if (dentistaError || !dentista) throw new Error('No se encontró el dentista indicado.');

const { data: catalogo, error: catalogoError } = await supabase
  .from('catalogo_servicios')
  .select('id, nombre_servicio, precio_venta_base')
  .eq('dentista_id', dentistaId)
  .eq('activo', true)
  .limit(20);
if (catalogoError) throw catalogoError;
if (!catalogo?.length) throw new Error('El dentista no tiene servicios activos.');

const estados = ['pendiente', 'confirmado', 'cancelado'] as const;
const filas = Array.from({ length: cantidad }, (_, index) => {
  const servicio = catalogo[index % catalogo.length];
  const precio = Number(servicio.precio_venta_base || 0);
  const descuento = index % 4 === 0 ? 5 : 0;
  const subtotal = redondearDinero(precio * (1 + (index % 2)));
  const montoDescuento = redondearDinero(subtotal * descuento / 100);
  const fecha = new Date(Date.now() - index * 86400000).toISOString();
  return {
    telegram_message_id: 0,
    dentista_id: dentistaId,
    canal_origen: 'telegram_bot',
    fecha_creacion: fecha,
    datos_json: {
      simulado: true,
      seed_id: seedId,
      paciente: `Paciente simulado ${index + 1}`,
      items: [{ servicio_detectado: servicio.nombre_servicio, cantidad: index % 2 + 1 }],
      descuento_porcentaje: descuento,
      confianza_extraccion: 1,
    },
    calculo_costos: {
      paciente: `Paciente simulado ${index + 1}`,
      items: [{ nombre_servicio: servicio.nombre_servicio, cantidad: index % 2 + 1 }],
      subtotal_bruto: subtotal,
      descuento_porcentaje: descuento,
      monto_descuento: montoDescuento,
      total_neto: redondearDinero(subtotal - montoDescuento),
    },
    estado: estados[index % estados.length],
  };
});

if (aplicar) {
  const { error } = await supabase.from('cotizaciones_tracker').insert(filas);
  if (error) throw error;
}

console.log(JSON.stringify({
  ok: true,
  accion: aplicar ? 'insert' : 'dry-run',
  dentista: dentista.nombre,
  cantidad,
  seed_id: seedId,
  estados: { pendiente: Math.ceil(cantidad / 3), confirmado: Math.ceil(cantidad / 3), cancelado: Math.floor(cantidad / 3) },
}));
if (!aplicar) console.log('No se escribieron datos. Agrega --apply para confirmar.');
