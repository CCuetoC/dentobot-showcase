const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SECRET_KEY_PATTERN =
  /(token|secret|password|credential|authorization|api[_-]?key|access[_-]?key|private[_-]?key)/i;

interface ExportTable {
  name: string;
  select: string;
}

const EXPORT_TABLES: ExportTable[] = [
  {
    name: "dentistas",
    select:
      "id,id_telegram,nombre,clinica,telefono_display,direccion,ciudad,distrito,pais,moneda,rol_acceso,fecha_registro,onboarding_completo,paleta_color",
  },
  {
    name: "suscripciones",
    select:
      "id,dentista_id,estado,proveedor,proveedor_cliente_id,periodo,fecha_inicio,fecha_fin,limite_prueba_cotizaciones,created_at,updated_at,motivo_exencion",
  },
  {
    name: "catalogo_servicios",
    select:
      "id,dentista_id,codigo,nombre_servicio,categoria,precio_venta_base,activo,created_at,codigo_cdt,descripcion_comercial,permite_descuento,origen_catalogo",
  },
  {
    name: "catalogo_servicios_aliases",
    select:
      "id,dentista_id,servicio_id,alias,alias_normalizado,activo,created_at",
  },
  {
    name: "cotizaciones_tracker",
    select:
      "id,telegram_message_id,dentista_id,datos_json,calculo_costos,estado,fecha_creacion,fecha_actualizacion,canal_origen,correlation_id,emision_estado,pdf_telegram_message_id",
  },
  {
    name: "ai_usage_events",
    select:
      "id,dentista_id,tipo_entrada,modelo,caracteres_entrada,segundos_audio,created_at,openai_request_id,input_tokens,output_tokens,total_tokens,estado,cotizacion_id,correlation_id,palabras_entrada",
  },
  {
    name: "pagos",
    select:
      "id,dentista_id,suscripcion_id,proveedor,proveedor_pago_id,proveedor_evento_id,metodo,periodo,monto,moneda,estado,created_at,updated_at,intencion_pago_id,plan_id,dias_pase",
  },
  {
    name: "mercadopago_payment_intents",
    select:
      "id,dentista_id,suscripcion_id,plan_id,dias_pase,monto,moneda,estado,external_reference,preference_id,payment_id,created_at,updated_at",
  },
  {
    name: "mercadopago_prepago_concesiones",
    select:
      "id,dentista_id,suscripcion_id,intencion_pago_id,pago_id,proveedor_pago_id,plan_id,dias_pase,monto,moneda,fecha_inicio,fecha_fin,estado,revocado_at,revocado_event_id,created_at,updated_at",
  },
];

function argumentValue(name: string): string | null {
  const index = Deno.args.indexOf(name);
  return index >= 0 ? Deno.args[index + 1] || null : null;
}

function requireTenantId(): string {
  const value = Deno.args[0]?.trim();
  if (!value || !UUID_PATTERN.test(value)) {
    throw new Error(
      "Uso: export_tenant_data.ts <DENTISTA_UUID> --output <RUTA_ABSOLUTA>",
    );
  }
  return value;
}

function requireOutputPath(): string {
  const value = argumentValue("--output")?.trim();
  if (!value || !/^[A-Za-z]:[\\/]/.test(value)) {
    throw new Error(
      "La ruta --output debe ser absoluta y estar fuera del repositorio.",
    );
  }
  const workdir = Deno.cwd().replace(/[\\/]$/, "").toLowerCase();
  const normalized = value.replaceAll("/", "\\").toLowerCase();
  if (normalized === workdir || normalized.startsWith(`${workdir}\\`)) {
    throw new Error("La exportación debe guardarse fuera del repositorio.");
  }
  return value;
}

function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SECRET_KEY_PATTERN.test(key))
      .map(([key, nested]) => [key, redactSecrets(nested)]),
  );
}

async function getRows(
  baseUrl: string,
  serviceRoleKey: string,
  tenantId: string,
  table: ExportTable,
): Promise<unknown[]> {
  const url = new URL(`/rest/v1/${table.name}`, baseUrl);
  url.searchParams.set("select", table.select);
  url.searchParams.set("dentista_id", `eq.${tenantId}`);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    const body = await response.text();
    if (!response.ok) {
      throw new Error(`REST ${table.name} respondió ${response.status}`);
    }
    const parsed = body ? JSON.parse(body) : [];
    return Array.isArray(parsed) ? parsed : [parsed];
  } finally {
    clearTimeout(timeoutId);
  }
}

const tenantId = requireTenantId();
const outputPath = requireOutputPath();
const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
}

const tables: Record<string, unknown[]> = {};
for (const table of EXPORT_TABLES) {
  tables[table.name] = redactSecrets(
    await getRows(supabaseUrl, serviceRoleKey, tenantId, table),
  ) as unknown[];
}

await Deno.writeTextFile(
  outputPath,
  JSON.stringify(
    {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      tenant_id: tenantId,
      scope: "operator_authorized_tenant_export",
      tables,
    },
    null,
    2,
  ),
);

console.log(JSON.stringify({
  ok: true,
  tenant_id: tenantId,
  output: outputPath,
  rows: Object.fromEntries(
    Object.entries(tables).map(([name, rows]) => [name, rows.length]),
  ),
}));
