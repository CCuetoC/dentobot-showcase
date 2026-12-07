import { parseMetricsRange } from './validation.ts';
import {
  FETCH_TIMEOUTS_MS,
  FetchTimeoutError,
  fetchConTimeout,
} from '../_shared/fetch-timeout.ts';
import { calcularEstadoSincronizacionOpenAI } from './sync-status.ts';
import { captureSentryException } from '../_shared/observability.ts';

const DEFAULT_LOCAL_ORIGIN = 'http://localhost:4173';

function configuredOrigins(): string[] {
  return (Deno.env.get('ADMIN_DASHBOARD_ORIGINS') || DEFAULT_LOCAL_ORIGIN)
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);
}

function corsHeaders(request: Request): Headers {
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  });
  const origin = request.headers.get('origin');
  if (origin && configuredOrigins().includes(origin.replace(/\/$/, ''))) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  return headers;
}

function json(request: Request, body: unknown, status = 200): Response {
  const headers = corsHeaders(request);
  headers.set('Content-Type', 'application/json');
  return new Response(JSON.stringify(body), { status, headers });
}

function log(event: string, data: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ level: 'info', event, ...data }));
}

function errorLog(event: string, data: Record<string, unknown> = {}): void {
  console.error(JSON.stringify({ level: 'error', event, ...data }));
}

function bearerToken(request: Request): string | null {
  const value = request.headers.get('authorization') || '';
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

interface AuthUser {
  email?: string | null;
}

interface AdminDentist {
  email?: string | null;
  rol_acceso?: string | null;
}

function supabaseConfig(): { url: string; serviceRoleKey: string } | null {
  const url = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  if (!url || !serviceRoleKey) return null;
  return { url: url.replace(/\/$/, ''), serviceRoleKey };
}

async function getAuthenticatedUser(
  config: { url: string; serviceRoleKey: string },
  token: string,
): Promise<AuthUser | null> {
  const response = await fetchConTimeout(`${config.url}/auth/v1/user`, {
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${token}`,
    },
  }, FETCH_TIMEOUTS_MS.supabase, 'ADMIN_AUTH_TIMEOUT');
  if (!response.ok) return null;
  return await response.json() as AuthUser;
}

async function hasAdminRole(
  config: { url: string; serviceRoleKey: string },
  email: string,
): Promise<boolean> {
  const url = new URL(`${config.url}/rest/v1/dentistas`);
  url.searchParams.set('select', 'email,rol_acceso');
  url.searchParams.set('email', `eq.${email}`);
  url.searchParams.set('rol_acceso', 'eq.admin');
  url.searchParams.set('limit', '2');

  const response = await fetchConTimeout(url, {
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
    },
  }, FETCH_TIMEOUTS_MS.supabase, 'ADMIN_ROLE_LOOKUP_TIMEOUT');
  if (!response.ok) return false;

  const rows = await response.json() as AdminDentist[];
  return rows.length === 1 && rows[0].email?.trim().toLowerCase() === email
    && rows[0].rol_acceso === 'admin';
}

async function callMetricsRpc(
  config: { url: string; serviceRoleKey: string },
  functionName: string,
  range: { desde: string; hasta: string },
): Promise<unknown> {
  const response = await fetchConTimeout(`${config.url}/rest/v1/rpc/${functionName}`, {
    method: 'POST',
    headers: {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_desde: range.desde, p_hasta: range.hasta }),
  }, FETCH_TIMEOUTS_MS.supabase, `ADMIN_METRICS_RPC_${functionName.toUpperCase()}_TIMEOUT`);
  if (!response.ok) {
    throw new Error(`metrics_rpc_status_${response.status}`);
  }
  return await response.json();
}

async function readKpis(
  config: { url: string; serviceRoleKey: string },
  range: { desde: string; hasta: string },
): Promise<unknown> {
  const [global, porUsuario, syncStatus] = await Promise.all([
    callMetricsRpc(config, 'obtener_kpis_comerciales_dentobot', range),
    callMetricsRpc(config, 'obtener_kpis_por_tenant_dentobot', range),
    readOpenAICostSyncStatus(config),
  ]);

  const globalObject = global && typeof global === 'object' && !Array.isArray(global)
    ? global as Record<string, unknown>
    : {};
  const ia = globalObject.ia && typeof globalObject.ia === 'object' && !Array.isArray(globalObject.ia)
    ? globalObject.ia as Record<string, unknown>
    : {};
  return {
    global: {
      ...globalObject,
      ia: {
        ...ia,
        costo_ultima_sincronizacion_at: syncStatus.ultimaSincronizacionAt,
        costo_sincronizacion_estado: syncStatus.estado,
        costo_sincronizacion_edad_horas: syncStatus.edadHoras,
      },
    },
    por_usuario: porUsuario,
  };
}

async function readOpenAICostSyncStatus(
  config: { url: string; serviceRoleKey: string },
) {
  const url = new URL(`${config.url}/rest/v1/openai_usage_daily`);
  url.searchParams.set('select', 'sincronizado_at');
  url.searchParams.set('tipo_metrica', 'eq.costs');
  url.searchParams.set('sincronizado_at', 'not.is.null');
  url.searchParams.set('order', 'sincronizado_at.desc');
  url.searchParams.set('limit', '1');

  try {
    const response = await fetchConTimeout(url, {
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
      },
    }, FETCH_TIMEOUTS_MS.supabase, 'ADMIN_COST_SYNC_STATUS_TIMEOUT');
    if (!response.ok) {
      errorLog('openai_cost_sync_status_upstream_failed', { status: response.status });
      return calcularEstadoSincronizacionOpenAI(null);
    }
    const rows = await response.json() as Array<{ sincronizado_at?: string | null }>;
    return calcularEstadoSincronizacionOpenAI(rows[0]?.sincronizado_at || null);
  } catch (error) {
    errorLog('openai_cost_sync_status_failed', {
      reason: error instanceof FetchTimeoutError ? error.code : 'upstream_error',
    });
    return calcularEstadoSincronizacionOpenAI(null);
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (request.method !== 'GET') {
    return json(request, { error: 'Método no permitido' }, 405);
  }

  const origin = request.headers.get('origin');
  if (origin && !configuredOrigins().includes(origin.replace(/\/$/, ''))) {
    return json(request, { error: 'Origen no permitido' }, 403);
  }

  const config = supabaseConfig();
  const token = bearerToken(request);
  if (!config || !token) {
    return json(request, { error: 'No autorizado' }, 401);
  }

  try {
    const user = await getAuthenticatedUser(config, token);
    const email = user?.email?.trim().toLowerCase();
    if (!email || !(await hasAdminRole(config, email))) {
      log('admin_metrics_access_denied');
      return json(request, { error: 'Acceso administrativo requerido' }, 403);
    }

    const range = parseMetricsRange(new URL(request.url).searchParams);
    const data = await readKpis(config, range);
    log('admin_metrics_read', { range: 'validated' });
    return json(request, data);
  } catch (error) {
    void captureSentryException(error, {
      functionName: 'admin-metrics',
      stage: 'request',
    }).catch(() => undefined);
    const message = error instanceof Error ? error.message : 'unknown_error';
    if (message.includes('intervalo máximo') || message.includes('intervalo debe')) {
      return json(request, { error: message }, 400);
    }
    if (error instanceof FetchTimeoutError) {
      errorLog('admin_metrics_timeout', { reason: error.code });
      return json(request, {
        error: 'El servicio de métricas tardó demasiado. Inténtalo nuevamente en unos segundos.',
        code: 'upstream_timeout',
      }, 504);
    }
    errorLog('admin_metrics_failed', { reason: message });
    return json(request, { error: 'No se pudieron cargar las métricas' }, 500);
  }
});
