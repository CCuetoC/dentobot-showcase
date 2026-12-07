/**
 * Valida el tarifario oficial antes de importarlo a Supabase.
 * No realiza conexiones ni escrituras remotas.
 */

interface TariffRow {
  codigoCdt: string;
  categoria: string;
  nombre: string;
  precioBase: number;
  costoLaboratorio: number;
  codigoInterno: string;
}

const SOURCE_PATH = 'DentoBot - Tarifario Clínico Oficial.sql';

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
  const rows: TariffRow[] = [];
  const rowPattern = /^\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*([0-9]+(?:\.[0-9]+)?),\s*([0-9]+(?:\.[0-9]+)?)\),?(?:\s*--.*)?$/;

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

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`VALIDATION_ERROR: ${message}`);
}

const sql = await Deno.readTextFile(SOURCE_PATH);
const rows = parseRows(sql);
const names = new Set(rows.map((row) => row.nombre));
const internalCodes = new Set(rows.map((row) => row.codigoInterno));
const duplicatedCdt = [...new Set(
  rows
    .map((row) => row.codigoCdt)
    .filter((code, index, all) => all.indexOf(code) !== index),
)].sort();

assert(rows.length === 116, `Se esperaban 116 servicios y se encontraron ${rows.length}`);
assert(names.size === rows.length, 'Hay nombres de servicio duplicados');
assert(internalCodes.size === rows.length, 'Hay códigos internos duplicados');
assert(rows.every((row) => row.precioBase >= 0), 'Hay precios base negativos');
assert(rows.every((row) => row.costoLaboratorio >= 0), 'Hay costos de laboratorio negativos');

const byCategory = rows.reduce<Record<string, number>>((counts, row) => {
  counts[row.categoria] = (counts[row.categoria] || 0) + 1;
  return counts;
}, {});

console.log(JSON.stringify({
  ok: true,
  source: SOURCE_PATH,
  total: rows.length,
  unique_names: names.size,
  unique_internal_codes: internalCodes.size,
  repeated_cdt_codes: duplicatedCdt,
  categories: byCategory,
  sample: rows.slice(0, 3),
}, null, 2));
