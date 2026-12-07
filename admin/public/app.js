const config = window.DENTOBOT_ADMIN_CONFIG || {};
const loginView = document.querySelector('#login-view');
const dashboardView = document.querySelector('#dashboard-view');
const googleLogin = document.querySelector('#google-login');
const logout = document.querySelector('#logout');
const refresh = document.querySelector('#refresh');
const fromDate = document.querySelector('#from-date');
const toDate = document.querySelector('#to-date');
const loginStatus = document.querySelector('#login-status');
const dashboardStatus = document.querySelector('#dashboard-status');
const accountEmail = document.querySelector('#account-email');
const periodLabel = document.querySelector('#period-label');
const areaPlaceholder = document.querySelector('#area-placeholder');
const areaEyebrow = document.querySelector('#area-eyebrow');
const areaTitle = document.querySelector('#area-title');
const areaDescription = document.querySelector('#area-description');
const ADMIN_REQUEST_TIMEOUT_MS = 15000;

class DashboardTimeoutError extends Error {
  constructor() {
    super('DASHBOARD_REQUEST_TIMEOUT');
    this.name = 'DashboardTimeoutError';
  }
}

const AREA_DEFINITIONS = {
  admin: {
    eyebrow: 'DENTOBOT · ADMINISTRACIÓN',
    title: 'Panel de métricas',
    description: 'Consulta el estado comercial y operativo de la plataforma. El panel muestra datos agregados y no incluye información clínica.',
    documentTitle: 'DentoBot · Panel administrativo',
  },
  center: {
    eyebrow: 'DENTOBOT · CENTROS',
    title: 'Panel del centro dental',
    description: 'Esta área está reservada para la futura gestión web de centros dentales y sus usuarios.',
    documentTitle: 'DentoBot · Panel del centro',
  },
  dentist: {
    eyebrow: 'DENTOBOT · DENTISTAS',
    title: 'Panel del dentista',
    description: 'Esta área está reservada para el futuro acceso web de los dentistas fuera de Telegram.',
    documentTitle: 'DentoBot · Panel del dentista',
  },
};

function currentArea() {
  const segment = window.location.pathname.split('/').filter(Boolean)[0];
  return Object.hasOwn(AREA_DEFINITIONS, segment) ? segment : 'admin';
}

const activeArea = currentArea();

let supabaseClient;

function markActiveArea() {
  for (const link of document.querySelectorAll('[data-area-link]')) {
    const isActive = link.dataset.areaLink === activeArea;
    link.classList.toggle('active', isActive);
    if (isActive) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function showAreaPlaceholder() {
  const definition = AREA_DEFINITIONS[activeArea];
  document.title = definition.documentTitle;
  areaEyebrow.textContent = definition.eyebrow;
  areaTitle.textContent = definition.title;
  areaDescription.textContent = definition.description;
  areaPlaceholder.hidden = false;
  loginView.hidden = true;
  dashboardView.hidden = true;
}

function setStatus(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle('error', isError);
}

function peruToday() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function shiftDate(value, days) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function limaMidnight(value) {
  return new Date(`${value}T00:00:00-05:00`).toISOString();
}

function formatNumber(value) {
  return new Intl.NumberFormat('es-PE').format(Number(value || 0));
}

function formatMoney(value) {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    minimumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatOpenAICost(ia) {
  if (!ia?.costo_disponible || ia.costo_usd_global_en_periodo == null) {
    return 'No disponible';
  }

  const value = Number(ia.costo_usd_global_en_periodo);
  if (!Number.isFinite(value)) return 'No disponible';

  return `USD ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(value)}`;
}

function formatOpenAISyncState(ia) {
  const states = {
    actualizado: 'Actualizado',
    atrasado: 'Atrasado',
    fallido: 'Fallido',
  };
  return states[ia?.costo_sincronizacion_estado] || 'No disponible';
}

function formatOpenAISyncAge(ia) {
  const rawAge = ia?.costo_sincronizacion_edad_horas;
  if (rawAge == null) return 'No disponible';
  const age = Number(rawAge);
  if (!Number.isFinite(age)) return 'No disponible';
  return `${new Intl.NumberFormat('es-PE', {
    maximumFractionDigits: 1,
  }).format(age)} horas`;
}

function withTimeout(promise, timeoutMs) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new DashboardTimeoutError()), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}

async function fetchDashboard(input, init = {}, timeoutMs = ADMIN_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) throw new DashboardTimeoutError();
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeZone: 'America/Lima',
  }).format(new Date(value));
}

function formatDateTime(value) {
  if (!value) return 'No disponible';
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Lima',
  }).format(new Date(value));
}

function addMetric(list, label, value) {
  const term = document.createElement('dt');
  term.textContent = label;
  const definition = document.createElement('dd');
  definition.textContent = value;
  list.append(term, definition);
}

function renderSummary(summary, global) {
  const container = document.querySelector('#summary-cards');
  container.replaceChildren();
  const cards = [
    ['Usuarios comerciales', formatNumber(summary.usuarios_comerciales)],
    ['Usuarios con actividad', formatNumber(summary.usuarios_con_actividad)],
    ['Cotizaciones confirmadas', formatNumber(summary.cotizaciones_confirmadas)],
    ['Ingresos aprobados', formatMoney(summary.ingresos_aprobados_pen)],
    ['Costo real OpenAI', formatOpenAICost(global.ia)],
  ];
  for (const [label, value] of cards) {
    const card = document.createElement('article');
    card.className = 'summary-card';
    const labelElement = document.createElement('span');
    labelElement.className = 'label';
    labelElement.textContent = label;
    const valueElement = document.createElement('strong');
    valueElement.className = 'value';
    valueElement.textContent = value;
    card.append(labelElement, valueElement);
    container.append(card);
  }
}

function renderUsers(users) {
  const body = document.querySelector('#users-table-body');
  body.replaceChildren();
  if (!users.length) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.className = 'empty-row';
    cell.colSpan = 6;
    cell.textContent = 'No hay usuarios comerciales en el período seleccionado.';
    row.append(cell);
    body.append(row);
    return;
  }

  for (const user of users) {
    const row = document.createElement('tr');
    const identity = document.createElement('td');
    const name = document.createElement('div');
    name.className = 'user-name';
    name.textContent = user.nombre || 'Usuario sin nombre';
    const clinic = document.createElement('div');
    clinic.className = 'user-clinic';
    clinic.textContent = user.clinica || 'Consultorio no informado';
    identity.append(name, clinic);

    const state = document.createElement('td');
    const stateBadge = document.createElement('span');
    stateBadge.className = 'state';
    stateBadge.textContent = user.estado_comercial || 'sin estado';
    state.append(stateBadge);

    const quotes = document.createElement('td');
    quotes.textContent = `${formatNumber(user.cotizaciones_confirmadas_en_periodo)} en período`;
    const historical = document.createElement('div');
    historical.className = 'subtle';
    historical.textContent = `${formatNumber(user.cotizaciones_confirmadas_historicas)} históricas`;
    quotes.append(historical);

    const revenue = document.createElement('td');
    revenue.textContent = formatMoney(user.ingresos_aprobados_pen);
    const payments = document.createElement('div');
    payments.className = 'subtle';
    payments.textContent = `${formatNumber(user.pagos_aprobados_pen)} pagos aprobados`;
    revenue.append(payments);

    const ai = document.createElement('td');
    ai.textContent = `${formatNumber(user.ia_solicitudes)} solicitudes`;
    const tokens = document.createElement('div');
    tokens.className = 'subtle';
    tokens.textContent = `${formatNumber(user.ia_tokens)} tokens`;
    const audio = document.createElement('div');
    audio.className = 'subtle';
    audio.textContent = `${formatNumber(user.ia_segundos_audio)} s de audio`;
    ai.append(tokens, audio);

    const center = document.createElement('td');
    center.className = 'subtle';
    center.textContent = user.centro_nombre || 'Sin centro asignado';

    row.append(identity, state, quotes, revenue, ai, center);
    body.append(row);
  }
}

function renderDetails(global) {
  const payments = document.querySelector('#payments-detail');
  payments.replaceChildren();
  addMetric(payments, 'Aprobados en PEN', formatNumber(global.pagos?.aprobados_en_pen));
  addMetric(payments, 'Reembolsos', formatMoney(global.pagos?.reembolsos_pen));
  addMetric(payments, 'Pendientes', formatNumber(global.pagos?.pendientes));
  addMetric(payments, 'Rechazados', formatNumber(global.pagos?.rechazados));
  addMetric(payments, 'Días hasta primer pago', global.pagos?.dias_hasta_primer_pago_promedio == null ? '—' : `${global.pagos.dias_hasta_primer_pago_promedio} días`);

  const ai = document.querySelector('#ai-detail');
  ai.replaceChildren();
  addMetric(ai, 'Costo real OpenAI', formatOpenAICost(global.ia));
  addMetric(ai, 'Estado de sincronización', formatOpenAISyncState(global.ia));
  addMetric(ai, 'Última sincronización', formatDateTime(global.ia?.costo_ultima_sincronizacion_at));
  addMetric(ai, 'Edad de sincronización', formatOpenAISyncAge(global.ia));
  addMetric(ai, 'Solicitudes', formatNumber(global.ia?.solicitudes_en_periodo));
  addMetric(ai, 'Completadas', formatNumber(global.ia?.solicitudes_completadas));
  addMetric(ai, 'Audio procesado', `${formatNumber(global.ia?.segundos_audio)} s`);

  const ops = document.querySelector('#ops-detail');
  ops.replaceChildren();
  addMetric(ops, 'Webhooks fallidos', formatNumber(global.operacion?.telegram_webhooks_fallidos));
  addMetric(ops, 'Dead letter', formatNumber(global.operacion?.telegram_webhooks_dead_letter));
  addMetric(ops, 'Pases por vencer', formatNumber(global.operacion?.pases_por_vencer_7_dias));
  addMetric(ops, 'Usuarios exentos', formatNumber(global.cuentas?.exentas));
  addMetric(ops, 'Centros modelados', '0 · fase futura');
}

function renderMetrics(payload) {
  const global = payload.global || {};
  const byUser = payload.por_usuario || {};
  renderSummary(byUser.resumen || {}, global);
  renderUsers(Array.isArray(byUser.usuarios) ? byUser.usuarios : []);
  renderDetails(global);
  const start = fromDate.value;
  const end = toDate.value;
  periodLabel.textContent = `${start} → ${end}`;
}

async function loadMetrics() {
  if (!supabaseClient) return;
  refresh.disabled = true;
  setStatus(dashboardStatus, 'Cargando métricas…');
  try {
    const { data: { session } } = await withTimeout(
      supabaseClient.auth.getSession(),
      10000,
    );
    if (!session?.access_token) {
      showLogin('La sesión terminó. Vuelve a iniciar sesión.');
      return;
    }
    const desde = limaMidnight(fromDate.value);
    const hasta = limaMidnight(shiftDate(toDate.value, 1));
    const url = new URL(config.metricsUrl);
    url.searchParams.set('desde', desde);
    url.searchParams.set('hasta', hasta);
    const response = await fetchDashboard(url, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: 'no-store',
    }, ADMIN_REQUEST_TIMEOUT_MS);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) {
        showLogin('La sesión expiró. Vuelve a iniciar sesión.');
        return;
      }
      if (response.status === 403) {
        throw new Error('Esta cuenta no tiene rol administrativo.');
      }
      throw new Error(payload.error || 'No se pudieron cargar las métricas.');
    }
    renderMetrics(payload);
    const syncState = payload.global?.ia?.costo_sincronizacion_estado;
    if (syncState === 'atrasado') {
      setStatus(dashboardStatus, 'Métricas cargadas. La sincronización de costos de OpenAI está atrasada.', true);
    } else if (syncState === 'fallido') {
      setStatus(dashboardStatus, 'Métricas cargadas, pero no se pudo verificar la sincronización de costos de OpenAI.', true);
    } else {
      setStatus(dashboardStatus, 'Métricas actualizadas.');
    }
  } catch (error) {
    setStatus(
      dashboardStatus,
      error instanceof DashboardTimeoutError
        ? 'Las métricas tardaron demasiado. Inténtalo nuevamente en unos segundos.'
        : error instanceof Error
          ? error.message
          : 'No se pudieron cargar las métricas.',
      true,
    );
  } finally {
    refresh.disabled = false;
  }
}

function showLogin(message = '') {
  loginView.hidden = false;
  dashboardView.hidden = true;
  setStatus(loginStatus, message, Boolean(message));
}

function showDashboard(session) {
  loginView.hidden = true;
  dashboardView.hidden = false;
  accountEmail.textContent = session.user.email || '';
  void loadMetrics();
}

async function startGoogleLogin() {
  googleLogin.disabled = true;
  setStatus(loginStatus, 'Abriendo Google…');
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: new URL('/admin', window.location.origin).toString(),
      scopes: 'openid email profile',
    },
  });
  if (error) setStatus(loginStatus, error.message, true);
  googleLogin.disabled = false;
}

async function start() {
  markActiveArea();
  if (activeArea !== 'admin') {
    showAreaPlaceholder();
    return;
  }

  document.title = AREA_DEFINITIONS.admin.documentTitle;
  areaPlaceholder.hidden = true;

  if (!config.supabaseUrl || !config.supabasePublishableKey || !config.metricsUrl) {
    setStatus(loginStatus, 'Falta configurar el panel administrativo en Vercel.', true);
    googleLogin.disabled = true;
    return;
  }

  if (!window.supabase?.createClient) {
    setStatus(loginStatus, 'No se pudo cargar el cliente de autenticación.', true);
    googleLogin.disabled = true;
    return;
  }

  supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
  });

  const today = peruToday();
  toDate.value = today;
  fromDate.value = shiftDate(today, -29);
  googleLogin.addEventListener('click', () => void startGoogleLogin());
  refresh.addEventListener('click', () => void loadMetrics());
  logout.addEventListener('click', () => void supabaseClient.auth.signOut());
  fromDate.addEventListener('change', () => setStatus(dashboardStatus, 'Pulsa «Actualizar» para aplicar el período.'));
  toDate.addEventListener('change', () => setStatus(dashboardStatus, 'Pulsa «Actualizar» para aplicar el período.'));

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => {
      if (session) showDashboard(session);
      else showLogin();
    }, 0);
  });

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session) showDashboard(session);
  else showLogin();
}

void start();
