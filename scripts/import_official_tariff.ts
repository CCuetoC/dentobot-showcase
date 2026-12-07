/**
 * Importa el tarifario oficial a catalogo_servicios.
 *
 * Uso seguro por defecto (solo valida):
 *   deno run --allow-read --allow-env --allow-net scripts/import_official_tariff.ts
 *
 * Escritura explícita:
 *   deno run --allow-read --allow-env --allow-net scripts/import_official_tariff.ts --apply
 */

interface TariffRow {
  codigoCdt: string;
  categoria: string;
  nombre: string;
  precioBase: number;
  costoLaboratorio: number;
  codigoInterno: string;
}

interface CatalogoInsert {
  codigo: string;
  codigo_cdt: string;
  nombre_servicio: string;
  categoria: string;
  costo_insumos_base: number;
  costo_fijo_sillon: number;
  margen_ganancia_sugerido: number;
  precio_venta_base: number;
  costo_laboratorio: number;
  permite_descuento: boolean;
  origen_catalogo: 'oficial';
  activo: boolean;
}

const SOURCE_PATH = 'DentoBot - Tarifario Clínico Oficial.sql';
const APPLY = Deno.args.includes('--apply');

function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*["']?([^"']*)["']?\s*$/);
    if (match) env[match[1]] = match[2];
  }
  return env;
}

function readEnvValue(env: Record<string, string>, key: string): string {
  const value = env[key];
  if (!value) throw new Error(`Falta ${key} en .env`);
  return value;
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 70);
}

function parseRows(sql: string): TariffRow[] {
  const rowPattern = /^\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*([0-9]+(?:\.[0-9]+)?),\s*([0-9]+(?:\.[0-9]+)?)\),?(?:\s*--.*)?$/;
  const rows: TariffRow[] = [];

  for (const line of sql.split(/\r?\n/)) {
    const match = line.trim().match(rowPattern);
    if (!match) continue;

    const [, codigoCdt, categoria, nombre, precio, laboratorio] = match;
    rows.push({
      codigoCdt,
      categoria,
      nombre,
      precioBase: Number(precio),
      costoLaboratorio: Number(laboratorio),
      codigoInterno: `OFICIAL_${codigoCdt}_${slugify(nombre)}`,
    });
  }

  return rows;
}

function toCatalogoInsert(row: TariffRow): CatalogoInsert {
  return {
    codigo: row.codigoInterno,
    codigo_cdt: row.codigoCdt,
    nombre_servicio: row.nombre,
    categoria: row.categoria,
    // El tarifario entrega PVP autorizado; no inventamos un desglose de costos.
    costo_insumos_base: 0,
    costo_fijo_sillon: 0,
    margen_ganancia_sugerido: 0,
    precio_venta_base: row.precioBase,
    costo_laboratorio: row.costoLaboratorio,
    permite_descuento: true,
    origen_catalogo: 'oficial',
    activo: true,
  };
}

const env = parseEnv(await Deno.readTextFile('.env'));
const rows = parseRows(await Deno.readTextFile(SOURCE_PATH));
if (rows.length !== 116) {
  throw new Error(`Se esperaban 116 servicios; se encontraron ${rows.length}`);
}

const records = rows.map(toCatalogoInsert);
const internalCodes = new Set(records.map((record) => record.codigo));
if (internalCodes.size !== records.length) {
  throw new Error('Los códigos internos generados no son únicos');
}

console.log(JSON.stringify({
  mode: APPLY ? 'apply' : 'dry-run',
  source: SOURCE_PATH,
  total: records.length,
  sample: records.slice(0, 3),
}, null, 2));

if (!APPLY) {
  console.log('Dry-run completado. Usa --apply para escribir en Supabase.');
  Deno.exit(0);
}

const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2.49.1');
const supabase = createClient(
  readEnvValue(env, 'SUPABASE_URL'),
  readEnvValue(env, 'SUPABASE_SERVICE_ROLE_KEY'),
  { auth: { persistSession: false } },
);

const { error: schemaError } = await supabase
  .from('catalogo_servicios')
  .select('codigo_cdt, costo_laboratorio, origen_catalogo')
  .limit(1);

if (schemaError) {
  throw new Error(`El esquema preparado no está aplicado: ${schemaError.message}`);
}

for (let index = 0; index < records.length; index += 50) {
  const batch = records.slice(index, index + 50);
  const { error } = await supabase
    .from('catalogo_servicios')
    .upsert(batch, { onConflict: 'codigo' });

  if (error) {
    throw new Error(`Error importando lote ${index + 1}: ${error.message}`);
  }
}

console.log(`Importación completada: ${records.length} servicios oficiales.`);
