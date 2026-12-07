# DentoBot — Plan y estado operativo del proyecto

> **PLAN VIGENTE — Pivot a pases prepago con Mercado Pago Preference API**
>
> Esta sección es la fuente actual de verdad para pagos y reemplaza las secciones
> históricas que describen suscripciones recurrentes mediante `/preapproval`.
> Las secciones antiguas se conservan como contexto de implementación previa.

## Revalidación por fases — 16/09/2026

La fuente canónica del código funcional es `origin/main`, rama `main`; la
entrada de la Fase 0 fue el SHA `6ad8fde766290b402dacb0a79f4fde3a109b68e` y
el release vigente de la Fase 4 quedó integrado en
`eb84ce46d623dc5ee30768b1b7f095f09d71263f`, confirmado después del push.
La evidencia de esta captura está consolidada en
[`docs/release-manifest-20260916-phase4-runtime.md`](docs/release-manifest-20260916-phase4-runtime.md).
El cambio se desarrolló en una rama aislada y se integró como un commit
exclusivo. El runtime de `telegram-bot` está activo en la versión 199. El
propietario confirmó como **PASS** el smoke de audio hasta PDF y el caso de
texto con tres procedimientos y múltiples opciones.

### Limpieza de integraciones de Mercado Pago — 19/09/2026

El propietario eliminó desde Mercado Pago las aplicaciones legacy **DentoBot
Suscripciones** y **DentoBot Checkout Transparente**. DentoBot conserva como
integración activa **DentoBot Checkout Pro** (`3865976678947075`). La aplicación
**AutoBitacora** pertenece a otro proyecto y quedó intacta.

La limpieza fue administrativa y no modificó pagos, webhooks, precios,
credenciales productivas ni compatibilidad legacy del código. Los secretos
`MERCADOPAGO_SUBSCRIPTIONS_*` quedan fuera de esta limpieza hasta verificar sus
consumidores desplegados; los secretos `MERCADOPAGO_CHECKOUT_PRO_*` permanecen
activos.

## Plan vigente — mejoras incrementales y decisiones de auditoría

Este plan reemplaza cualquier checklist anterior que marque como cerradas las
fases de hardening sin distinguir su fecha de evidencia. La implementación
actual comienza por la Fase 0 y avanzará con commits, pruebas y despliegues
aislados; las migraciones serán forward-only.

| Fase | Estado al iniciar este plan |
|---|---|
| 0. Línea base, reconciliación documental y ADR | Cerrada |
| 1. Seguridad interna y separación de entornos | Integrada en `origin/main` y activa en `telegram-bot` v199 |
| 2. Correcciones financieras de Mercado Pago | Validada y desplegada |
| 3. Trial atómico y onboarding consistente | Implementada y activa en `telegram-bot` v199 |
| 4. Entrega de PDF y errores de Telegram | Implementada y activa en `telegram-bot` v199 |
| 5. Límites de recursos y resiliencia | Implementada y activa en `telegram-bot` v199 y `mini-app-api` v100 |
| 6. Métricas, dashboard y release engineering | Implementada y desplegada selectivamente |

### Release de observabilidad dual — 19/09/2026

La instrumentación de Sentry y Langfuse quedó implementada de forma opcional y
fail-open, sin tablas, endpoints ni migraciones nuevas. Sentry captura errores
sanitizados en las cuatro Edge Functions. Langfuse Cloud US recibe spans OTLP
solo de transcripción, extracción y corrección; no recibe prompts, respuestas,
audio ni datos clínicos identificables.

El módulo común está en
`supabase/functions/_shared/observability.ts`. El flujo de OpenAI conserva la
misma correlación para la persistencia de `ai_usage_events`, Sentry y Langfuse.
La persistencia operativa de tokens y el costo real sincronizado desde OpenAI
Costs API no cambian. El código se despliega con `LANGFUSE_ENABLED=false` hasta
configurar y verificar los secretos en Supabase.

Variables documentadas en `.env.example`:

- `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`;
- `LANGFUSE_ENABLED`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`,
  `LANGFUSE_BASE_URL`, `LANGFUSE_SAMPLE_RATE`;
- `OBSERVABILITY_TIMEOUT_MS`.

La evidencia, pruebas de sanitización y rollback se registran con el ADR
[`0020-observabilidad-dual-sentry-langfuse.md`](docs/adr/0020-observabilidad-dual-sentry-langfuse.md).

### Cierre operativo del release — 16/09/2026

- Smoke de audio hasta la entrega del PDF: **PASS**, confirmado por el
  propietario.
- Smoke de texto con tres procedimientos y múltiples opciones: **PASS**,
  confirmado por el propietario.
- No quedan pendientes funcionales inmediatos de las fases 1–6. Las menciones
  históricas a despliegue o smoke “pendiente” se conservan como evidencia de la
  fecha en que fueron capturadas, pero no representan tareas abiertas.

### Cierre preparado de autenticación interna legacy — 16/09/2026

- Commit funcional: `21894ec` (`security: remove legacy internal auth fallback`).
- `telegram-bot` ya no acepta `x-dentobot-internal-key` ni interpreta
  `SUPABASE_SERVICE_ROLE_KEY` como credencial de otra función.
- El receptor acepta únicamente la solicitud canónica firmada con
  `DENTOBOT_INTERNAL_HMAC_SECRET`, timestamp vigente, firma HMAC-SHA256,
  UUIDs de cotización/tenant y usuario de Telegram.
- El `SUPABASE_SERVICE_ROLE_KEY` permanece en el servidor para las consultas
  internas a Supabase; su uso como header de autenticación entre funciones fue
  retirado.
- No se creó ni modificó ninguna migración.
- Validación local: **122 pruebas, 0 fallos**; `deno check`, `node --check` y
  `git diff --check` en `PASS`.
- El commit funcional se integró en `origin/main` mediante el merge
  `525996a84b0af5c301ab7cfef6fa58f4fdd1e94b`. En la captura inicial el
  despliegue del bot y el smoke posterior seguían pendientes; posteriormente
  quedaron cerrados con `telegram-bot` v199 y smoke **PASS**.

### Release de la Fase 4 — 16/09/2026

- Commit de integración en `main`: `eb84ce46d623dc5ee30768b1b7f095f09d71263f`.
- La entrega mantiene estados persistentes por intento y distingue un rechazo
  definitivo antes del envío de un resultado ambiguo después de contactar a
  Telegram. No se libera ni se reenvía automáticamente una entrega incierta.
- Captions, resúmenes y mensajes dinámicos se envían sin `parse_mode` para
  conservar literalmente nombres de pacientes, servicios, piezas y datos de
  perfil.
- Se añadió el runbook
  [`docs/runbooks/pdf-delivery-reconciliation.md`](docs/runbooks/pdf-delivery-reconciliation.md)
  y pruebas para reintentos, `message_id` y caracteres especiales.
- No se creó una migración ni un endpoint nuevo. El archivo local
  `20260913235126_pdf_delivery_state.sql` corresponde a la migración lógica
  remota ya aplicada `20260913235817` (`pdf_delivery_state`).
- Validación: **126 pruebas, 0 fallos**, `deno check`, `node --check` y
  `git diff --check` en `PASS`.
- Runtime: `telegram-bot` quedó activo en v199 con el paquete completo y sin
  omitir assets. El hash remoto del bundle es
  `97035c615573362ff673f51d85614ac5b57840d1fe35dd37a98d037ff4bde7a2`.
- Smoke de Telegram: **PASS**, confirmado posteriormente por el propietario
  para audio y texto con tres procedimientos y múltiples opciones.

### Release histórico de las fases 5 y 6 — 15/09/2026

- Código integrado en `origin/main`: `fe57fffef124b42342319646cc9c7df97eb0088d`.
- Fase 5: `mini-app-api` incorpora cursor estable para reportes, `has_more`,
  aviso de límite en la Mini App y rate limit para `PATCH /catalogo/:id/precio`.
  El guard de audio de 8 MiB/60 segundos está versionado en el mismo release,
  pero todavía no se activó en el runtime de `telegram-bot`: el paquete actual
  incluye logo y fuentes embebidos y supera el límite de revisión automática de
  despliegue. No se omitieron assets ni se alteró el código de la Fase 4.
- Fase 6: `admin-metrics` usa timeouts explícitos, autorización administrativa
  exacta, `Cache-Control: no-store` y expone la edad/estado de la última
  sincronización real de costos OpenAI. El dashboard conserva los tokens por
  tenant como telemetría y no calcula costos a partir de ellos.
- Supabase: `mini-app-api` v100 (`78c82c5d...`) y `admin-metrics` v6
  (`188ad0d3...`) están `ACTIVE`; `telegram-bot` v198 y
  `mercadopago-webhook` v68 no se modificaron.
- Vercel: `dentobotpanel` quedó publicado en producción mediante el despliegue
  `dpl_<redacted>`; el alias activo es
  `https://panel.example.com/admin`.
- Validación local: **119 pruebas, 0 fallos**, `deno check`, `node --check` y
  `git diff --check` en `PASS`. GitHub Actions verificó el commit con estado
  `success` (run `35053123928`).
- Smoke Telegram: **PASS**, confirmado posteriormente por el propietario para
  audio y texto con tres procedimientos y múltiples opciones.
- No se aplicaron migraciones en esas fases. La Fase 4 permanece fuera de este
  release; la Fase 3 se documenta en la sección vigente de esta fecha.

### Release de la Fase 3 — 16/09/2026

- Commit de código: `43569269f0fa756b83e6fc0ed0b6091b0f7536e3`.
- La RPC `obtener_o_crear_dentista_onboarding` agrupa la creación o recuperación
  del tenant, el catálogo y el trial en una transacción serializada por chat.
- La RPC `reclamar_cotizacion_emision_v3` agrupa autorización, conteo de
  emisiones reservadas y reclamación de la cotización. El bot ya no decide la
  emisión a partir de una lectura de acceso separada.
- Migración lógica: `20260915192509_atomic_trial_onboarding`, ya aplicada en
  Supabase y ahora representada en el checkout local. No se reescribió
  `schema_migrations` ni se ejecutó DDL duplicado en remoto.
- Validación local: **122 pruebas, 0 fallos**; `deno check`, `node --check` y
  `git diff --check` correctos. El `supabase start` aplicó todas las
  migraciones desde cero; `db reset` quedó interrumpido por un `EOF` del motor
  Docker al limpiar un contenedor auxiliar.
- Runtime: `telegram-bot` permanece en versión 198 por el límite de revisión
  del paquete con assets embebidos. No se usó un bypass ni se subió una versión
  incompleta.
- Smoke Telegram: **PASS**, confirmado posteriormente por el propietario para
  audio y texto con tres procedimientos y múltiples opciones.

### Release de la Fase 1 — histórico inmediato

- Commit de código: `cc78691` (`feat: sign internal requests and isolate payment environments`).
- `telegram-bot` 197, `mini-app-api` 97, `mercadopago-webhook` 66 y
  `admin-metrics` 4 están `ACTIVE` en Supabase.
- La firma HMAC está configurada mediante `DENTOBOT_INTERNAL_HMAC_SECRET`.
- El smoke de audio y el caso de texto con tres procedimientos terminaron en
  `PASS` después del despliegue.
- El receptor conserva compatibilidad temporal con el header anterior porque
  el webview de Telegram Web no expuso un destino automatizable para probar el
  emisor de la Mini App. No se eliminará esa compatibilidad sin evidencia
  adicional.

La evidencia de la línea base está en
[`docs/release-manifest-20260915.md`](docs/release-manifest-20260915.md). Las
recomendaciones rechazadas o condicionadas se explican en los ADR enlazados
desde [`docs/adr/README.md`](docs/adr/README.md); no se reactivan por aparecer
en una auditoría sin evidencia nueva.

### Release histórico de la Fase 2

- Commit de código: `16a023f` (`feat: harden prepaid payment retries and refunds`).
- Migración aplicada de forma forward-only:
  `20260915180500_payment_attempts_and_checkout_retry.sql`.
- `mini-app-api` quedó en versión 99 y `mercadopago-webhook` en versión 68;
  `telegram-bot` y `admin-metrics` no recibieron cambios funcionales de esta
  fase.
- Se añadió `mercadopago_payment_attempts`, se habilitó la renovación después
  de `vencida`/`cancelada` y se agregó el interruptor server-side
  `MERCADOPAGO_CHECKOUT_ENABLED`.
- Los reembolsos parciales, contracargos, mediaciones y estados ambiguos no
  revocan automáticamente el acceso: quedan en `revision_manual`.
- Validación: `111 passed`, `deno check` de las dos funciones afectadas y
  `git diff --check` en `PASS`; smoke de audio y texto con tres procedimientos
  en `PASS`.
- La evidencia completa, incluyendo los SHA de artefacto y la limitación de la
  prueba HMAC desde la Mini App, está en el manifiesto de release.

### Estado del baseline anterior — histórico

- [x] Fase 0: baseline, esquema, migraciones y reglas de auditoría
  documentados; la reconciliación es forward-only y no reescribe el historial
  remoto.
- [x] Fase 1: RLS, privilegios y RPC administrativas verificadas en Supabase.
- [x] Fase 2: operaciones de cotización con alcance explícito por tenant.
- [x] Fase 3: checkout idempotente, concesiones prepago y reembolsos seguros;
  la transición `pending → approved` y la máquina de estados monotónica están
  incluidas en `origin/main`.
- [x] Fase 4: entrega de PDF con estados persistentes y recuperación de
  `processing` atascado mediante lease de 15 minutos; commit `75612cc`.
- [x] Fase 5: aliases clínicos explícitos por tenant, sin fallback implícito.
- [x] Fase 6: RPC de métricas comerciales agregadas y protegidas.
- [x] Fase 7: dashboard web separado en Vercel con Google OAuth y rutas
  `/admin`, `/center` y `/dentist` aisladas.
- [x] Fase 8: endurecimiento operativo completado. CI usa runtimes vigentes,
  los timeouts existentes permanecen activos y la Mini App incorpora límites
  persistentes por tenant para checkout, PDF y escrituras de catálogo. Se añade
  una verificación reproducible de migraciones desde cero en
  `.github/workflows/verify-supabase-migrations.yml`; el primer run remoto
  terminó en `success` (run `34940230013`) después de reproducir las
  migraciones y ejecutar el lint. La exportación administrativa,
  backup/restore e incidentes están definidos en
  [`docs/operational-continuity.md`](docs/operational-continuity.md) y la
  purga automática continúa deshabilitada. El asesor de rendimiento reporta 9
  avisos informativos; se conservan y se reevalúan con carga real según
  [`docs/index-review-20260914.md`](docs/index-review-20260914.md). El
  sincronizador de Usage/Costs de OpenAI continúa con workflow diario y run
  manual `34934598606` en `PASS`. El smoke manual de Telegram posterior al
  despliegue de `mini-app-api` fue confirmado como `PASS` por el propietario
  del proyecto el 15/09/2026.

### Runtime verificado

| Componente | Estado/version |
|---|---:|
| `telegram-bot` | ACTIVE, versión 195 |
| `mini-app-api` | ACTIVE, versión 95 |
| `mercadopago-webhook` | ACTIVE, versión 64 |
| `admin-metrics` | ACTIVE, versión 3 |
| Suite Deno | 102 pruebas, 0 fallos |

El smoke posterior al despliegue de cada fase funcional terminó en `PASS`,
incluido el smoke manual posterior a `mini-app-api` versión 95 confirmado el
15/09/2026.
La nueva migración remota `20260915013020_reclaim_stale_telegram_updates`
recupera leases vencidos sin reclamar ejecuciones concurrentes y conserva el
límite de tres intentos.

Las secciones posteriores que mencionan SHA, versiones, cantidades de
migraciones o resultados de pruebas anteriores son registros históricos de su
respectiva fecha. No deben leerse como el estado actual si contradicen el
manifiesto vigente; una auditoría debe revalidar `origin/main` y Supabase.

## Histórico — Estado verificado del release — 13/09/2026

La fuente canónica revisada es `main` en `origin/main`. El commit funcional
auditado es `d19e27280703ad18863af36e4ceaccd4d9a66393`; la reconciliación
técnica posterior quedó en `ec6d512` y `origin/main` contiene además los
seguimientos documentales aislados. El worktree principal conserva
auditorías locales no versionadas; no hay cambios de aplicación pendientes en
ese baseline desplegado.
La instrumentación comercial ya quedó implementada como RPC de lectura; el
dashboard administrativo web está publicado como proyecto Vercel separado en
`https://panel.example.com/admin`. La Fase 3 de pagos y la Fase 6 de
métricas están implementadas. Google OAuth, CORS y la autorización del tenant
administrativo fueron validados el 14/09/2026.

### Histórico — Revalidación del historial de migraciones — 14/09/2026

La reconciliación forward-only quedó revalidada contra `origin/main` en
`ec6d512` y el proyecto Supabase
`<project-ref>`. El checkout contiene 49 archivos de migración; Supabase
registra 112 entradas, equivalentes a 111 nombres lógicos únicos. Hay 48
correspondencias funcionales, una migración local cuyos efectos ya existen en
remoto (`preparar_catalogo_oficial`) y 63 entradas remotas que pertenecen al
histórico administrativo de Dentalink.

La verificación SQL remota confirmó RLS en todas las tablas de `public`,
`EXECUTE` exclusivo para `service_role` en las RPC críticas y asesor de
seguridad sin lints. No se reparó ni reescribió `schema_migrations` y no se
crearon migraciones vacías para copiar el histórico Dentalink. El 14/09 se
ejecutó `supabase db reset --local --no-seed` con Docker Desktop: las 49
migraciones locales se aplicaron desde cero y el historial local quedó alineado
con el remoto para esas 49 versiones. La consulta local no encontró tablas de
`public` sin RLS y confirmó las RPC críticas como `SECURITY DEFINER`.

El servicio local de Storage se excluyó porque la imagen disponible intenta
aplicar la migración interna inexistente `object-versioning-core`. Es una
limitación del conjunto de imágenes local, no una migración funcional pendiente
ni un cambio de producción. La migración de logos se hizo tolerante a que
`storage.buckets` todavía no exista durante el bootstrap, y el bucket queda
declarado en `supabase/config.toml`.

### Subfase operativa cerrada — límites de tiempo de integraciones

- [x] Las llamadas REST de `mini-app-api` y `mercadopago-webhook` usan un
  helper compartido con límites explícitos para Supabase, Storage, Mercado Pago
  y la llamada interna al bot.
- [x] Los timeouts no alteran payloads, precios, estados comerciales ni el
  comportamiento normal; un timeout de webhook conserva la respuesta de error
  necesaria para que el proveedor pueda reintentar.
- [x] Se añadieron pruebas del helper y la suite terminó con 90 pruebas
  exitosas y 0 fallos.
- [x] `mini-app-api` quedó desplegado como versión 92 y
  `mercadopago-webhook` como versión 62.
- [x] Smoke manual posterior al despliegue confirmado como `PASS`: audio,
  extracción, cálculo, confirmación y entrega del PDF.

Esta subfase no modifica migraciones, contratos públicos, catálogo, precios,
Google OAuth ni el flujo de Telegram. El siguiente smoke solo será necesario
si un cambio posterior vuelve a afectar alguno de esos flujos.

### Fase funcional completada — aislamiento de cotizaciones

- [x] Alcance por `dentista_id` aplicado a lecturas y mutaciones internas de
  cotizaciones, incluidas edición, cancelación, confirmación, emisión de PDF y
  búsqueda por mensaje de Telegram.
- [x] `deno check`, `git diff --check` y las 82 pruebas actuales pasan en la
  rama `codex/tenant-scoped-quotation-operations`.
- [x] Commit funcional: `0a2146dcfaebc17c51b0b25b4625cfa0c8e0143d`.
- [x] Push a `origin/main`; cierre documental: `e5ef67ac13f4b9150613bed8ca1ee77774bfaf36`.
- [x] Despliegue independiente de la función `telegram-bot`.
- [x] Smoke de audio hasta la entrega del PDF: `PASS`.
- [x] Smoke adicional por texto con tres procedimientos y múltiples opciones:
  extracción, cálculo y PDF: `PASS`.

Esta fase no modifica contratos públicos, pagos, catálogo ni frontend. Queda
incorporada al estado vigente. La reconciliación del historial quedó cerrada de
forma forward-only y está documentada en
[`docs/migration-history-reconciliation.md`](docs/migration-history-reconciliation.md).

El fundamento de las decisiones que suelen confundirse en una auditoría está
en [`docs/adr/README.md`](docs/adr/README.md) y en los ADR individuales. Allí se
distingue entre contratos vigentes, evidencia comprobada, histórico/legacy y
propuestas no implementadas; no se usa para invalidar hallazgos.

- [x] `mercadopago-webhook` desplegado en Supabase como versión 55.
- [x] Corregida la validación de firmas del simulador: `live_mode:false` usa el
  secreto de prueba para la firma, mientras la consulta del pago conserva el
  entorno indicado por la URL.
- [x] `deno check`, `git diff --check` y suite completa ejecutados: 82 pruebas
  exitosas y 0 fallos.
- [x] Smoke de Telegram `PASS`: audio recibido, transcripción, extracción,
  cálculo determinista, confirmación y entrega de PDF.
- [x] Controles históricos de pagos cerrados: duplicado idempotente, firma
  inválida rechazada y estados no aprobados sin activación.

El resultado aprobado de la prueba comercial controlada fue un `pass_1m`
temporal de S/5 en PEN para el tenant de Luis: una intención aprobada y un
único pago del proveedor, sin duplicación. El importe fue solo de prueba; los
precios oficiales continúan siendo S/99, S/274, S/524 y S/999.

La excepción temporal quedó retirada y la política comercial operativa fue
restaurada: Luis volvió a `exenta` con fecha de vencimiento nula. El pago, la
intención y los eventos históricos se conservaron. No se documentan
identificadores de pago, secretos ni datos sensibles.

La ruta de retorno duplicado del RPC quedó incorporada en las migraciones del
ledger y del guard de intención única (`20260913210100_prepaid_grant_ledger.sql`
y `20260913210845_prepaid_grant_single_intent_guard.sql`): la referencia
calificada a `suscripciones.fecha_fin` evita el error de columna ambigua y
permite devolver `duplicado` sin insertar otro pago ni extender el acceso. El
archivo local intermedio `20260911000000_fix_prepaid_duplicate_result.sql` se
retiró porque quedó superado por esas migraciones posteriores.

### Endurecimiento de permisos — revisión 12/09/2026

Se aplicaron en el proyecto remoto las migraciones locales
`20260913023906_security_baseline_permissions.sql` y
`20260913024204_security_baseline_policy_cleanup.sql`, alineadas con el
historial de migraciones registrado por Supabase. Mantienen RLS en las
tablas internas, revocan privilegios de `anon` y `authenticated`, otorgan
acceso de servidor a `service_role`, y dejan la RPC de aplicación de pagos sin
`EXECUTE` público. La segunda migración elimina políticas de denegación
duplicadas que no cambiaban el acceso, pero sí generaban avisos de rendimiento.

La verificación posterior devolvió `lints: []` en el asesor de seguridad de
Supabase. La migración `20260913070940_add_foreign_key_indexes_for_audit_and_payments.sql`
resolvió las cuatro claves foráneas sin índice detectadas anteriormente. El
asesor conserva diecisiete avisos informativos de índices sin uso; se mantienen
para revisión con carga real y `EXPLAIN`, no se eliminan automáticamente. Las
migraciones de permisos e índices están incluidas en `origin/main` desde los
commits `597615b` y `f5cdfdf`, respectivamente.

## Estado vigente — catálogo dinámico y matching seguro

La extracción clínica de texto, audio y correcciones usa los nombres activos
del catálogo privado del tenant. OpenAI recibe únicamente esos nombres
canónicos: nunca precios, costos, márgenes, IDs internos, credenciales ni datos
de otros dentistas. El catálogo completo se mantiene separado y se consulta de
nuevo para el cálculo determinista.

Los nombres se normalizan con Unicode NFD y primero se intenta una coincidencia
exacta normalizada (o código exacto normalizado). El resolver consulta aliases
explícitos activos por tenant y no usa coincidencias implícitas por subconjuntos
de palabras. Los nombres personalizados se aceptan dentro del tenant; los
inexistentes o ambiguos se rechazan con `SERVICIO_NO_ENCONTRADO` y un mensaje
amigable. Si no hay procedimientos activos, el bot no llama a OpenAI, no crea
cotización y pide activar el catálogo desde la Mini App.

La implementación se validó con procedimientos similares, complejos y
personalizados, incluyendo acentos, puntuación, códigos y duplicados ambiguos.

## Fase 5a — Base de aliases explícitos por tenant — IMPLEMENTADA

La fase 5a se cerró en el commit `d31df487f1c2b554017d298c2ccf8747f939b8d9`.
Se incorporaron las migraciones `20260913232540_aliases_explicitos_por_tenant.sql`
y `20260913232908_aliases_explicitos_por_tenant_hardening.sql`.

- La tabla `catalogo_servicios_aliases` conserva el alias original y su forma
  normalizada, exige pertenencia al mismo `dentista_id` y evita colisiones por
  tenant.
- RLS está habilitado, `anon` y `authenticated` no tienen privilegios, y el
  acceso queda reservado al servidor mediante `service_role`.
- La clave foránea compuesta impide que un alias apunte a un servicio de otro
  tenant. El asesor de seguridad remoto devolvió `lints: []`.
- La tabla está inicialmente vacía; esta fase no inventa aliases ni cambia
  todavía la decisión de matching para expresiones existentes.
- El resolver admite aliases explícitos válidos y rechaza aliases ambiguos o
  fuera del catálogo activo. El comportamiento estricto se activa en la fase
  5b siguiente.

La validación local terminó con 85 pruebas exitosas, `deno check` y
`git diff --check` en `PASS`. `telegram-bot` quedó desplegado como versión 190
con el código de este commit. El smoke posterior fue confirmado manualmente
como `PASS`: audio recibido, transcripción, extracción, cálculo, confirmación y
entrega del PDF. El intento automatizado anterior falló únicamente por el
puente de control del navegador y no envió el audio.

## Fase 5b — Inventario y activación estricta de aliases — IMPLEMENTADA

La auditoría de 186 cotizaciones históricas identificó dos formas abreviadas
no ambiguas: `Profilaxis` y `Resina Simple`. Se verificó que cada una resuelve a
un único servicio canónico en los cinco catálogos privados activos. Las formas
`Corona`, `Exodoncia`, `Endodoncia`, `Blanqueamiento` y `Resina Compuesta` tienen
varias prestaciones compatibles y permanecen rechazadas hasta que exista una
aclaración o un alias más específico.

- La migración local y remota es
  `20260914035214_aliases_explicitos_catalogo_inicial.sql`.
- Se registraron 10 aliases activos, dos por tenant privado; la plantilla
  global no recibe aliases.
- El fallback de coincidencia única por palabras fue retirado del resolver.
- Una abreviación nueva requiere un alias explícito perteneciente al tenant y
  pasa por la misma normalización Unicode antes de poder usarse.
- La suite específica terminó con 13 pruebas exitosas y el tipado completo de
  `telegram-bot` pasó.
- Commit y push de la activación: `d19e27280703ad18863af36e4ceaccd4d9a66393`.
- La suite completa terminó con 90 pruebas exitosas y `git diff --check` pasó.
- `telegram-bot` quedó desplegado como versión 193; el smoke posterior fue
  `PASS`, con audio recibido una sola vez, alias `Resina Simple` resuelto,
  cotización confirmada y PDF entregado.

## Estado vigente — migración prepago implementada

La migración a pagos únicos está implementada en `origin/main` hasta el bloque 6;
la Fase 3 de idempotencia, concesiones y reembolsos se documenta a continuación.
El flujo activo usa Checkout Pro mediante Preference API; no crea ni utiliza
`/preapproval`. Los cuatro pases vigentes son `pass_1m` (30 días, S/99),
`pass_3m` (90 días, S/274), `pass_6m` (180 días, S/524) y `pass_1y` (365 días,
S/999), con renovación manual.

El backend crea una intención interna antes de solicitar la preferencia. El
webhook consulta el pago en Mercado Pago, valida firma, estado, monto y moneda
PEN, y el RPC `aplicar_pago_prepago` registra y aplica el pago de forma atómica
e idempotente. La extensión usa `max(now(), fecha_fin_actual) + días`; un mismo
`payment_id` no puede extender el acceso dos veces. Las suscripciones históricas
se conservan como registro del estado comercial, y el trial de 30 cotizaciones
emitidas y las cuentas exentas permanecen vigentes.

## Fase 3 — Checkout idempotente y ledger de reembolsos — IMPLEMENTADA

Esta fase se ejecutó en commits separados para limitar el radio de cambio:

### 3a. Idempotencia del checkout

- Commit `7d218eb`: la Mini App envía `x-idempotency-key` por operación y el
  backend conserva la transición compatible para clientes que todavía no lo
  envían.
- La clave es opaca, se valida y se registra por `dentista_id`; una repetición
  devuelve la misma intención/preferencia. Una nueva compra requiere una clave
  nueva.
- Se mantienen separados la idempotencia propia, la clave de Mercado Pago, el
  `payment_id` externo y la intención interna.

### 3b. Concesiones y reembolsos

- Commit `57e3f90`: se añadió
  `mercadopago_prepago_concesiones`, sin backfill de pagos históricos.
- Cada aprobación nueva registra plan, días, monto PEN, pago externo e
  intervalo de acceso. La unicidad cubre intención, pago interno y pago del
  proveedor.
- `revocar_pago_prepago` registra el reembolso una sola vez, revoca la
  concesión conocida y recalcula el acceso solo con concesiones activas. No
  reduce compras posteriores.
- Un pago histórico sin concesión queda en `revision_manual`; no se infieren
  fechas ni se revoca acceso automáticamente. En cuentas `exenta` se conserva
  el registro como `no_aplicable` sin cambiar el acceso.
- Una intención ya aprobada no puede recibir un segundo `payment_id`; se
  rechaza y debe crearse una intención nueva.
- Migraciones aplicadas en Supabase y presentes en el repositorio:
  `20260913210100_prepaid_grant_ledger.sql`,
  `20260913210524_prepaid_grant_ledger_hardening.sql` y
  `20260913210845_prepaid_grant_single_intent_guard.sql`.
- El webhook quedó desplegado como versión 60 con SHA
  `083563bbd3ea7d876f25913dcae39a7847103dc77f58eec03bc16774bfe1f10e`;
  `verify_jwt=false` se conservó y las otras dos funciones no se redeployaron.

### Verificación y límites

- `deno check` del webhook y `git diff --check`: `PASS`.
- Suite completa: **82 pruebas, 0 fallos**.
- Asesor de seguridad de Supabase: `lints: []`. Los avisos de rendimiento
  restantes son informativos sobre índices aún no usados; se conservan hasta
  tener carga real y `EXPLAIN`.
- Smoke después del despliegue: audio único, transcripción, cálculo,
  confirmación y PDF `Presupuesto_Paciente_de_prueba.pdf`: `PASS`.
- [x] Se ejecutó una prueba productiva controlada el 13/09/2026 con un pago de
  S/5.00 PEN con tarjeta (identificador interno terminado en `6198`). Mercado
  Pago aprobó el reembolso total y el webhook actualizó `pagos` y
  `mercadopago_payment_intents` a `reembolsado`.
- [x] El pago era anterior al ledger y el tenant de prueba era `exenta`, por lo
  que no tenía concesión prepaga que revocar. El acceso quedó sin cambios y la
  ruta segura aplicable fue revisión manual: no se infirieron fechas ni se
  modificó acceso histórico. Los identificadores de pago, reembolso y evento
  quedan en la base de datos para trazabilidad; ningún secreto o dato de tarjeta
  se incorporó a la documentación.

El rollback detiene nuevos cobros y promueve el último webhook validado. No se
borran pagos, intenciones, eventos ni concesiones; las correcciones de esquema
son migraciones posteriores.

## Fase 4 — Entrega de PDF sin duplicación — IMPLEMENTADA

La fase se implementó en el commit
`7d20eee3b19805811d9967c0255cd760539d8f17` y se desplegó únicamente en
`telegram-bot` como versión 191. `mini-app-api` y
`mercadopago-webhook` conservaron sus versiones desplegadas.

### Estado técnico persistente

- La migración `20260913235126_pdf_delivery_state.sql` añadió a
  `cotizaciones_tracker` el identificador de intento, el estado técnico de
  emisión y el identificador del mensaje PDF de Telegram.
- El ciclo explícito es:
  `pendiente → emitiendo → entregado → confirmado`, con
  `entrega_incierta` cuando el envío ocurrió pero no puede confirmarse la
  escritura posterior.
- Las RPC de reclamar, liberar, registrar entrega, confirmar y marcar entrega
  incierta usan `SECURITY DEFINER`, `search_path` controlado y `EXECUTE` solo
  para `service_role`.
- Un error antes de enviar permite liberar el intento. Después de intentar
  enviar, el sistema no libera ni reemite automáticamente; el caso incierto
  queda para reconciliación manual.
- La confirmación final conserva la idempotencia por cotización, tenant e
  intento, evitando doble PDF y doble incremento del contador.

### Validación y cierre

- [x] 85 pruebas, `deno check` y `git diff --check` en `PASS`.
- [x] Prueba transaccional remota de reclamar, registrar y confirmar, con
  rollback de los datos sintéticos.
- [x] Verificación de columnas, funciones protegidas, RLS y permisos remotos.
- [x] Asesor de seguridad de Supabase sin lints (`lints: []`).
- [x] Smoke manual posterior al despliegue: audio, transcripción, extracción,
  cálculo, confirmación y entrega del PDF: `PASS`.

El rollback de esta fase consiste en detener nuevas emisiones si fuera
necesario y promover el último despliegue validado. No se borran cotizaciones,
mensajes, pagos ni estados inciertos; cualquier corrección de esquema debe ser
forward-only y la reconciliación se realiza antes de reabrir el flujo.

## Fase 6 — Instrumentación comercial — IMPLEMENTADA

La RPC `public.obtener_kpis_comerciales_dentobot(p_desde, p_hasta)` se añadió
en el commit funcional `4e3e4b88e27d167a7795c284c938b9eb28fbcc45` mediante la migración
`20260913235900_kpis_comerciales_dentobot.sql`. Es una función de solo lectura,
con `SECURITY DEFINER`, `search_path = public, pg_temp`, y ejecución exclusiva
para `service_role`; `PUBLIC`, `anon` y `authenticated` no tienen `EXECUTE`.

### Contrato de la RPC

- El intervalo es explícito y semiabierto: `p_desde <= fecha < p_hasta`.
- Las fechas y diferencias de días se interpretan en `America/Lima`.
- Las cuentas comerciales se identifican por ausencia de una suscripción con
  `estado = 'exenta'`; no se usa email, nombre ni texto libre.
- Los pagos aprobados se cuentan con el estado interno `aprobado` y moneda
  `PEN`. Mercado Pago entrega `approved`, pero el webhook lo normaliza antes de
  persistirlo.
- La salida agregada incluye cuentas comerciales/exentas, uso de cotizaciones
  confirmadas, primer PDF, estado del trial, pagos aprobados/reembolsados,
  días hasta el primer pago, uso de IA, fallos de reintentos de Telegram y
  pases próximos a vencer.
- No se exponen pacientes, audios, nombres, `datos_json`, tokens de acceso ni
  identificadores externos de pago.
- El costo OpenAI visible es exclusivamente el importe real sincronizado desde
  `GET /v1/organization/costs`, global y expresado en USD. Si no existe una
  fila de Costs dentro del período, la RPC devuelve `null` y el dashboard
  muestra `No disponible`; no se calcula costo con tokens ni se muestra cero
  como sustituto. La atribución por tenant/cotización y la contribución parcial
  en PEN quedan fuera del contrato comercial.
- Los tokens por solicitud se conservan como telemetría interna protegida y
  aparecen agregados por usuario en el dashboard; nunca se convierten en
  costos.
- La entrega fallida de Mercado Pago no se presenta como cero: queda marcada
  como no disponible porque todavía no existe una tabla de delivery de ese
  webhook. La métrica existente de fallos corresponde al webhook de Telegram.

### Validación y límites

- [x] Esquema real inspeccionado antes de la migración.
- [x] Salida probada con una ventana de 30 días en Supabase.
- [x] Se observaron 2 cuentas comerciales y 2 exentas sin mezclar sus datos.
- [x] Seguridad remota: `SECURITY DEFINER`, `search_path` controlado y
  permisos exclusivos para `service_role`.
- [x] Asesor de seguridad de Supabase: `lints: []`.
- [x] Suite local: 90 pruebas, 0 fallos; las 3 pruebas específicas del rango
  administrativo también pasan.
- [x] `deno check` de `admin-metrics` y `node --check` del panel web pasan.
- [x] `git diff --check` en `PASS`.
- [x] Verificación remota repetida: la RPC por tenant devuelve la dimensión
  `tenant` con `centro_dental_disponible = false`, sin inferir centros desde el
  nombre de la clínica; `admin-metrics` permanece activo en versión 2 y el
  asesor de seguridad devuelve `lints: []`.

El dashboard administrativo web separado en Vercel consume esta RPC desde la
Edge Function `admin-metrics`, que valida identidad y rol. Está publicado en
`https://panel.example.com/admin`; `ADMIN_DASHBOARD_ORIGINS` incluye ese
origen y el redirect de Supabase Auth apunta a `/admin`. Google OAuth fue
configurado y validado con el tenant propietario; el navegador nunca recibe
`service_role` ni consulta tablas sensibles directamente. `/center` y
`/dentist` quedan como rutas reservadas para una fase posterior.

### Cierre del dashboard administrativo — 14/09/2026

- [x] Cambios frontend y rutas `/admin`, `/center` y `/dentist` incorporados en
  el commit `1104358` y enviados a `origin/main`.
- [x] Proyecto Vercel independiente: `dentobotpanel`, con dominio
  `https://panel.example.com`.
- [x] Variables de Production configuradas sin secretos privados:
  `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `ADMIN_METRICS_URL`.
- [x] `ADMIN_DASHBOARD_ORIGINS` actualizado en Supabase y tenant propietario
  asociado al correo autenticado de Google.
- [x] Redeploy de Production `dpl_<redacted>` en estado
  `READY`.
- [x] Verificación web: `/admin` autenticado y con métricas actualizadas;
  `/center` y `/dentist` muestran placeholders aislados.
- [x] No se exponen `service_role`, pacientes, audios ni datos clínicos en el
  navegador.

La Mini App solo envía `plan_id`, muestra los cuatro pases y abre el `init_point`
de Mercado Pago. No recibe ni envía datos de tarjeta. Las claves privadas y los
secretos de webhook permanecen en Supabase; nunca se incorporan al repositorio ni
al frontend.

### Cierre operativo del pivot

- [x] Bloques 0–6: línea base, intención/planes, Preference API, webhook, RPC
  atómico, Mini App y retiro controlado del flujo recurrente.
- [x] Pruebas automatizadas y regresión de audio → transcripción → extracción →
  cálculo → confirmación → PDF ejecutadas durante los despliegues funcionales.
- [x] Commits exclusivos enviados a `origin/main`; auditorías y audios locales
  permanecen fuera de Git.
- [x] Bloque 7 documental: documentar el pivot, rollback, rutas recurrentes
  desactivadas y protocolo smoke. La prueba productiva controlada quedó
  completada el 11/09/2026 y la excepción temporal fue retirada.

### Rollback

Ante una regresión, detener nuevos cobros, conservar los eventos recibidos y
revertir al último commit desplegado validado. No se deben borrar intenciones,
pagos ni eventos históricos. La reactivación requiere volver a verificar el
webhook y ejecutar el smoke test.

### Smoke test obligatorio después de cada push desplegado

Abrir o reclamar el chat de prueba de Telegram, adjuntar el archivo local
`audio_prueba_cotizacion.ogg` como documento, pulsar el botón azul de envío del
diálogo y verificar el audio visible. Luego confirmar transcripción, extracción,
resumen, cálculo, botón de confirmación y PDF entregado. Registrar `PASS` o
`FAIL` con la etapa afectada, sin guardar audio, tokens ni datos clínicos completos.

## Modelo comercial vigente

DentoBot utilizará Mercado Pago Checkout Pro mediante `POST /checkout/preferences`.
Se abandona como flujo activo `/preapproval` y la tokenización para débitos
automáticos. Las rutas recurrentes antiguas permanecen solo para compatibilidad
controlada y responden `410 GONE`; el usuario compra un pase de acceso y renueva
manualmente.

| `plan_id` | Duración | Precio |
|---|---:|---:|
| `pass_1m` | 30 días | S/99 |
| `pass_3m` | 90 días | S/274 |
| `pass_6m` | 180 días | S/524 |
| `pass_1y` | 365 días | S/999 |

Los planes, montos y días se validan exclusivamente en el servidor. La Mini App
solo envía `plan_id`; nunca envía monto, días ni `dentista_id`.

## Flujo aprobado

1. La Mini App llama a `POST /checkout/create-preference` con `{ plan_id }`.
2. `mini-app-api` valida la sesión de Telegram y obtiene el tenant real.
3. El backend crea una intención de pago interna y una preferencia con moneda PEN.
4. Se devuelve `init_point` y la Mini App abre Mercado Pago con
   `Telegram.WebApp.openLink(init_point)`.
5. `mercadopago-webhook` acepta `payment.created` y `payment.updated`, valida
   `x-signature`, consulta el pago real y verifica estado, monto y moneda.
6. Un RPC transaccional registra el pago y extiende el acceso con
   `max(now(), fecha_fin_actual) + días`.
7. La confirmación por Telegram se envía después de confirmar la transacción.

Los pagos pendientes, rechazados, cancelados o reembolsados no activan el acceso.
Un mismo `payment_id` nunca puede conceder días dos veces. `external_reference`
debe ser corto y resolver hacia la intención interna; no debe contener datos
clínicos ni depender de valores enviados por el navegador.

## Mini App y precios mostrados

La Mini App mostrará cuatro tarjetas como pagos únicos con renovación manual:

- Mensual: S/99.
- Trimestral: S/274; equivalente aproximado S/91.33 mensuales; ahorro S/23.
- Semestral: S/524; equivalente aproximado S/87.33 mensuales; ahorro S/70.
- Anual: S/999; equivalente aproximado S/83.25 mensuales; ahorro S/189.

## Ejecución y criterios de cierre

1. Línea base del repositorio, esquema, variables, pruebas y smoke test.
2. Modelo de intención de pago y tipos.
3. Endpoint seguro de Preference API.
4. Webhook de pagos, firma, consulta y correlación.
5. RPC atómico e idempotente para aplicar el pago.
6. Mini App con los cuatro pases.
7. Retiro controlado de `/preapproval`, documentación y regresión completa.

Cada bloque requiere prueba previa, cambio aislado, pruebas específicas, commit,
push a `origin/main`, verificación local/remota, despliegue y smoke test de audio
hasta PDF. Se mantiene el trial de 30 cotizaciones emitidas con PDF, las cuentas
exentas y el aislamiento por tenant. No se modifican audio, IA, cálculo clínico ni
PDF fuera de lo necesario para el nuevo flujo comercial.

## Estado de implementación — 25/08/2026

### Cierre técnico actual

DentoBot queda en estado de producción piloto. El flujo principal de texto, audio,
extracción clínica, edición y generación de PDF está congelado como baseline y no
debe modificarse sin pruebas de regresión del flujo completo.

El repositorio fue consolidado en commits reproducibles. Los archivos locales de
trabajo, adjuntos y salidas generadas quedan fuera del control de versiones.

### Endurecimiento técnico — 26/08/2026

Las recomendaciones de endurecimiento fueron implementadas incrementalmente y verificadas en `origin/main`. El cierre más reciente incluye el hotfix del secreto de Telegram (`5d9a3b8`), la validación comercial de pagos (`3f49360`) y la versión reproducible de `pdf-lib` (`a69f0c5`).

- Webhook de Telegram: los fallos transitorios devuelven `5xx` después de registrar `failed`, y los duplicados procesados responden `200` sin efectos repetidos.
- Emisión de cotizaciones: reclamación atómica por `cotizacion_id` y `dentista_id` antes de generar el PDF.
- DTO clínico: validación y normalización compartida para extracción y corrección.
- Dinero: redondeo de negocio centralizado en `redondearDinero()`.
- Acceso comercial: el RPC `obtener_acceso_suscripcion` es la única vía autorizante; sus fallos deniegan temporalmente.
- Backend legacy: eliminados `api/catalog.js` y `api/_telegram-auth.js`, sin consumidores activos.

Las migraciones `20260826165226_endurecer_idempotencia_y_acceso_comercial.sql` y `20260826170028_revocar_rpc_emision_publico.sql` están aplicadas en Supabase. La verificación local actual terminó con 25 pruebas exitosas. El endurecimiento está incluido en `origin/main` y desplegado en Supabase; la Mini App también está desplegada en Vercel con `MINI_APP_API_URL` configurada para Production y Preview.

### Mejora futura registrada

- [x] Extraer `redondearDinero()` a un módulo compartido (`supabase/functions/_shared/money.ts`) y reutilizarlo en `mini-app-api` para precios editados y en `scripts/seed_test_data.ts`. El PDF conserva sus `toFixed(2)` únicamente como presentación.
- [x] Validar monto exacto y moneda PEN en eventos comerciales antes de activar o extender suscripciones (`3f49360`).
- [x] Fijar `pdf-lib@1.17.1` en el código, `deno.json` y `deno.lock` (`a69f0c5`).
- [x] Pasar explícitamente el secreto configurado al adaptador de grammY y verificar el webhook autenticado (`5d9a3b8`).

Los pendientes de producción comercial anotados en esta revisión histórica
quedaron cerrados con la verificación del 11/09/2026: credenciales productivas,
webhook firmado, ciclo comercial controlado e idempotencia. El estado vigente y
las únicas acciones abiertas se mantienen en la sección de release al inicio de
este documento.

La revisión técnica final de seguridad y privacidad del 26/08/2026 quedó
completada como snapshot histórico:

- [x] Asesores de seguridad de Supabase sin hallazgos.
- [x] RLS activo en las tablas sensibles del esquema `public`.
- [x] Sin privilegios Data API para `anon` o `authenticated` en las tablas sensibles.
- [x] Sin ejecución pública de las funciones administrativas.
- [x] Bucket `dentist-logos` privado, limitado a 512 KB y a tipos de imagen permitidos.
- [x] Revisión del código sin exposición de `service_role`, claves de proveedores ni datos clínicos completos en el frontend.

La verificación posterior del hardening de permisos está registrada arriba y en
`docs/adr/README.md`; no se debe confundir este checklist histórico con la fecha
de la última consulta a los asesores de Supabase.

Esta revisión es técnica y no constituye una certificación legal de cumplimiento de la Ley 29733, GDPR o HIPAA.

La base multitenant ya está operativa en Supabase y desplegada en la Edge Function:

- [x] Catálogo oficial inicial de 116 servicios cargado como plantilla global
  (baseline histórico; el catálogo operativo vigente tiene 245 servicios).
- [x] Copia privada del catálogo por dentista mediante `/start`.
- [x] Perfil de clínica por Telegram y datos visibles en el PDF.
- [x] Perfil profesional separado por ciudad y distrito.
- [x] Mini App con selectores dependientes de ciudad y distrito para el catálogo peruano inicial.
- [x] `/reporte` mensual básico filtrado por dentista.
- [x] `canal_origen` preparado en cotizaciones.
- [x] Idempotencia de Telegram por `update_id`, reclamación atómica y máximo de tres intentos (`processing`, `processed`, `failed`, `dead_letter`).
- [x] RLS activo con denegación explícita para clientes públicos.
- [x] Modelos OpenAI separados: `gpt-transcribe` para audio y `gpt-5.6-luna` para extracción.
- [x] Protección antiabuso: límites de audio, texto, tratamientos y solicitudes de IA por dentista.
- [x] Métricas exactas por solicitud: modelo, `request_id`, tokens y duración de audio.
- [x] Correlación de consumo por cotización y agregaciones administrativas sin consumo adicional de IA.
- [x] Script local de reporte de métricas desde Supabase, sin llamadas a OpenAI.
- [x] Registro de caracteres, palabras y duración de audio por solicitud.
- [x] Tabla administrativa para agregados Usage/Costs y sincronizador protegido por `OPENAI_ADMIN_KEY`.
- [x] Contrato operativo documentado: `gpt-transcribe` → `gpt-5.6-luna`, sin fallback silencioso de proveedor.
- [x] Compatibilidad de Luna verificada directamente: responde JSON válido sin `temperature` ni `max_completion_tokens`.
- [x] Pruebas unitarias del núcleo determinista y corrección clínica: 9 pruebas, 0 fallos.
- [x] Prueba de contrato de Luna con orden sintética, JSON estructurado y salida segura.
- [x] Formateo monetario centralizado para PEN, USD y EUR en Telegram y PDF.
- [x] Interfaz Telegram estabilizada: un `ReplyKeyboardMarkup` contraído en el mensaje de bienvenida con exactamente dos `KeyboardButton` (`🔄 Reiniciar DentoBot` y `🦷 Abrir mi panel`), sin mensaje auxiliar invisible ni teclado persistente.

Bloques del plan completados:

- [x] Edición básica del catálogo por Telegram: precio y disponibilidad.
- [x] Edición básica de precios desde la Mini App con aislamiento por dentista.
- [x] Acceso de la Mini App autenticado mediante identidad validada de Telegram; Supabase Auth queda diferido para equipos multiusuario o acceso web externo.
- [x] Reportes detallados y exportables.
- [x] Reporte mensual enriquecido con promedio y tratamientos más solicitados.
- [x] Reporte mensual detallado y exportable en PDF mediante `/reporte`.
- [x] Etiquetas de estado orientadas al negocio: pendiente de emisión, emitida, en edición y descartada.
- [x] Script seguro de datos simulados por tenant, con dry-run y limpieza por `seed_id`.
- [x] Pruebas unitarias del motor determinista de precios.
- [x] Verificación de solo lectura del aislamiento multitenant (`scripts/verify_multitenant.ts`).
- [x] Verificación integral de solo lectura del proyecto (`scripts/verify_project.ts`).
- [x] Base de suscripciones/pagos y trial por 30 cotizaciones emitidas aplicada; Mercado Pago opera con pagos únicos mediante Checkout Pro, Preference API y webhooks firmados. Los pases vigentes son S/99, S/274, S/524 y S/999 para 30, 90, 180 y 365 días, respectivamente.
- [x] Precio comercial configurable por pase; el backend determina monto, duración y moneda PEN a partir de `plan_id`, sin aceptar valores comerciales del navegador.

El tarifario oficial es la fuente de precios finales. Las nueve filas globales
antiguas permanecen inactivas como `legacy`; no son servicios visibles ni forman
parte del catálogo operativo privado de 245 servicios.

### Nota de control de configuración de IA

El código histórico contenía referencias a `whisper-1`, DeepSeek y `gpt-4o-mini`, pero esas referencias no prueban que hayan sido usadas en producción. El flujo activo validado es `gpt-transcribe` para audio y `gpt-5.6-luna` para extracción clínica.

No se deben restaurar parámetros históricos de inferencia sin probarlos contra la API actual. En particular, la integración activa de Luna no envía `temperature` ni `max_completion_tokens`; la medición de tokens y la protección contra abuso se implementan fuera de la solicitud del modelo.

Cada modificación de IA debe incluir una prueba directa de API, una prueba de texto, una prueba de audio y una validación del cálculo determinista antes de desplegarse.

### Contrato de botones de Telegram (estado actual)

El mensaje de bienvenida es el único mensaje generado por `/start` para la interfaz inicial. Su `reply_markup` es un `ReplyKeyboardMarkup` de grammY (`Keyboard().resized()`, sin `.persistent()`), con dos botones:

```text
ReplyKeyboardMarkup
├── KeyboardButton: 🔄 Reiniciar DentoBot     (texto → responderInicio)
└── KeyboardButton: 🦷 Abrir mi panel         (web_app → Mini App autenticada)
```

No se mantiene un mensaje invisible ni un mensaje adicional “Accesos rápidos”. El ícono de cuadraditos junto al clip es la representación del teclado personalizado contraído en el cliente de Telegram. No es el `BotMenuButton` azul, el menú de comandos ni un `InlineKeyboardMarkup`. Esta configuración es común para todos los tenants, pero se aplica por chat al ejecutar `/start`; la URL del panel y los datos consultados siguen siendo específicos del dentista.

Los mensajes históricos que todavía contienen `🦷 Iniciar DentoBot` siguen siendo
compatibles. Las nuevas bienvenidas muestran `🔄 Reiniciar DentoBot` y generan
una nueva bienvenida con un `panel_token` vigente por 24 horas.

Al modificar esta interfaz, verificar como invariantes: un solo mensaje de bienvenida, exactamente dos `KeyboardButton`, ningún `.persistent()`, ningún mensaje auxiliar y ausencia de duplicación del `/start` ante reintentos del webhook.

Las interfaces internas con varios identificadores relacionados deben usar objetos tipados con nombres explícitos, no listas posicionales de UUIDs.

## Resumen ejecutivo

Convertir DentoBot de monotenant a multitenant donde **cada dentista es su propio tenant** con:
- Catálogo de servicios propio y editable (con plantilla de arranque)
- Perfil de clínica personalizable (aparece en el PDF)
- Soporte multi-divisa
- Sistema de pases prepago de pago único mediante pasarela de pago con webhook
- Reporte mensual bajo solicitud (`/reporte`)
- Campo `canal_origen` en cotizaciones (preparado para multi-canal futuro)
- Script de datos simulados para testing

## Decisión de canal: Telegram Bot + Mini App

**El producto vive 100% dentro del chat de Telegram.** Sin browser externo, sin app nativa, sin WhatsApp.

La **Telegram Mini App** es una interfaz visual que se abre como un panel *dentro* de Telegram (WebView embebido), sin salir del chat. La gestión visual de catálogo, historial y configuración ya está implementada. El acceso se autentica mediante `Telegram initData` o el token HMAC de panel validado por el backend; no se agrega un segundo login.

```
Fase 1 (este plan):  Telegram Bot multitenant completo
Fase 2 (futuro):     + Mini App dentro de Telegram para gestión visual
```

---

## Principios de diseño

### Evolución sin sobreajuste

Cada cambio debe ser pequeño, modular, reversible y verificable. Las pruebas deben comprobar contratos e invariantes, no forzar una respuesta exacta para un único ejemplo. No se agregan restricciones específicas de un tenant, proveedor, país o frase de entrada sin una necesidad de producto o seguridad. La configuración, los proveedores de IA, el negocio determinista, la persistencia, las métricas y la presentación deben evolucionar de forma independiente.

#### Control obligatorio después de cada push

Todo cambio desplegado debe pasar un smoke test en Telegram antes de iniciar la siguiente tarea: enviar el audio local `audio_prueba_cotizacion.ogg` y verificar transcripción, extracción clínica, cálculo, resumen, confirmación y PDF entregado. Ante cualquier fallo se detiene el plan, se investiga el despliegue y se repiten las regresiones y el smoke test. Los audios permanecen fuera del control de versiones y los mensajes de prueba no se eliminan sin confirmación explícita.

La ejecución corresponde al agente usando el archivo local ya disponible; no debe pedir al usuario que vuelva a adjuntar el audio ni que ejecute pasos manuales. La única excepción es que no exista una sesión de Telegram utilizable o que el navegador requiera una confirmación puntual para transmitir el archivo.

Procedimiento en Telegram Web: asegurar una pestaña autenticada en `https://web.telegram.org/k/#@DrDentoBot` y verificar el chat `Dr. Dento Bot`; si no existe, abrirla. Antes de enviar, contar los controles `Play audio` visibles. Ejecutar `Add an attachment` → `File` → seleccionar `C:\\dev\\personal\\dentobot-mvp\\audio_prueba_cotizacion.ogg` → en el cuadro de diálogo `Send File`, ignorar la tarjeta azul del archivo y pulsar el botón azul situado en la esquina inferior derecha del propio cuadro de diálogo, identificado por el símbolo blanco de Telegram; no pulsar botones azules de la página que queda detrás → comprobar que el cuadro desapareció → volver a contar `Play audio` y exigir un aumento exacto de uno → esperar el resumen → pulsar el último `✅ Confirmar y Crear PDF` → verificar el PDF y el mensaje de éxito. No usar `Photo or Video` para el audio. Cada conexión o lectura tendrá timeout corto y hasta tres intentos; si falla el puente, registrar `FAIL` y no enviar el archivo. Registrar `PASS` o `FAIL` con la etapa afectada y el código técnico, si existe.

| Principio | Decisión |
|---|---|
| Tenant | = `dentista` individual (solopreneur) |
| Catálogo | Plantilla global → copia editable por tenant al registrarse |
| Aislamiento | Filtro por `dentista_id`, plantilla global y políticas RLS deny-by-default |
| Suscripción | Campos base en DB; activación mediante eventos verificados de la pasarela |
| Divisa | Campo `moneda` por tenant; default `PEN`; símbolo derivado automáticamente |
| Integridad de pagos | `provider_event_id` único, idempotencia de webhooks y auditoría del estado del pago |

---

## Decisiones cerradas del producto

Las decisiones siguientes forman parte del contrato vigente. No son tareas
abiertas; cualquier cambio requiere una nueva revisión y regresión.

> [!IMPORTANT]
> **Pasarela de pago:** Mercado Pago Perú queda como proveedor inicial. La integración debe usar Checkout API y webhooks; la aprobación del pago provendrá exclusivamente de la pasarela.

> **Medios de pago:** Mercado Pago ofrece los medios disponibles para cada preferencia como pago único y requiere renovación manual al finalizar el periodo. La aplicación no inicia débitos recurrentes ni tokenización de tarjetas.

> [!IMPORTANT]
> **Precios comerciales vigentes:** S/99 por 30 días, S/274 por 90 días, S/524 por 180 días y S/999 por 365 días. Los importes se resuelven server-side y se mantienen configurables por entorno.

> **Trial:** 30 cotizaciones emitidas, con acceso completo. No existe un plan gratuito permanente; al emitir la número 30 se bloquean nuevas cotizaciones hasta activar una suscripción.

> [!NOTE]
> **Datos existentes:** La migración fue aditiva. Los datos históricos se conservaron y el dentista existente recibió su copia del tarifario oficial al usar `/start`.

---

## Proposed Changes

---

### COMPONENTE 1: Base de datos

#### [APPLIED] Migraciones `supabase/migrations/20260821073000_catalogo_por_dentista.sql` y relacionadas

**Ampliar tabla `dentistas` (perfil de clínica + suscripción + divisa):**

```sql
ALTER TABLE public.dentistas
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS telefono_display TEXT,
  ADD COLUMN IF NOT EXISTS direccion TEXT,
  ADD COLUMN IF NOT EXISTS ciudad TEXT DEFAULT 'Lima',
  ADD COLUMN IF NOT EXISTS pais TEXT DEFAULT 'PE',
  ADD COLUMN IF NOT EXISTS moneda TEXT DEFAULT 'PEN',
  ADD COLUMN IF NOT EXISTS plan TEXT DEFAULT 'free'
    CHECK (plan IN ('free', 'pro')),
  ADD COLUMN IF NOT EXISTS suscripcion_estado TEXT DEFAULT 'activo'
    CHECK (suscripcion_estado IN ('activo', 'cancelado', 'expirado')),
  ADD COLUMN IF NOT EXISTS suscripcion_expiracion TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS onboarding_completo BOOLEAN DEFAULT false;
```

**Agregar `canal_origen` a `cotizaciones_tracker`:**

```sql
-- Preparado para multi-canal: telegram_bot → mini_app → whatsapp (futuro)
ALTER TABLE public.cotizaciones_tracker
  ADD COLUMN IF NOT EXISTS canal_origen TEXT DEFAULT 'telegram_bot'
    CHECK (canal_origen IN ('telegram_bot', 'mini_app', 'whatsapp', 'api'));

CREATE INDEX IF NOT EXISTS idx_cotizaciones_canal
  ON public.cotizaciones_tracker(canal_origen);
```

**Hacer `catalogo_servicios` tenant-aware:**

```sql
ALTER TABLE public.catalogo_servicios
  ADD COLUMN IF NOT EXISTS dentista_id UUID
    REFERENCES public.dentistas(id) ON DELETE CASCADE;

-- Eliminar unique global en codigo
ALTER TABLE public.catalogo_servicios
  DROP CONSTRAINT IF EXISTS catalogo_servicios_codigo_key;

-- Unique compuesta: un dentista no puede tener el mismo código dos veces
CREATE UNIQUE INDEX IF NOT EXISTS idx_catalogo_dentista_codigo
  ON public.catalogo_servicios(dentista_id, codigo)
  WHERE dentista_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_catalogo_by_dentista
  ON public.catalogo_servicios(dentista_id);
```

> **Invariante:** `dentista_id IS NULL` = plantilla global de solo lectura para la app. `dentista_id IS NOT NULL` = catálogo editable del dentista.

**Función RPC para clonar plantilla al registrarse:**

```sql
CREATE OR REPLACE FUNCTION public.clonar_catalogo_para_dentista(p_dentista_id UUID)
RETURNS void AS $$
BEGIN
  INSERT INTO public.catalogo_servicios (
    dentista_id, codigo, nombre_servicio, categoria,
    costo_insumos_base, costo_fijo_sillon,
    margen_ganancia_sugerido, precio_venta_base, activo
  )
  SELECT
    p_dentista_id, codigo, nombre_servicio, categoria,
    costo_insumos_base, costo_fijo_sillon,
    margen_ganancia_sugerido, precio_venta_base, activo
  FROM public.catalogo_servicios
  WHERE dentista_id IS NULL AND activo = true
  ON CONFLICT DO NOTHING;
END;
$$ LANGUAGE plpgsql;
```

---

#### [APPLIED] Migraciones de suscripciones, Mercado Pago y roles comerciales

Aplicadas en Supabase. Incluyen:

- `suscripciones`: trial, suscripción activa, impaga, vencida/cancelada, periodo y referencias de Mercado Pago.
- `pagos`: pagos de tarjeta o Yape, estados, monto/moneda y claves idempotentes del proveedor.
- Índices por tenant y unicidad de eventos/pagos del proveedor.
- RPC `obtener_acceso_suscripcion(UUID)`, que deriva el trial contando únicamente cotizaciones `confirmado`.
- Trial inicial de 30 cotizaciones emitidas y RLS deny-by-default para tablas comerciales.

El webhook está desplegado como `mercadopago-webhook` y procesa eventos de pagos únicos después de consultar el pago real y validar firma, intención, tenant, monto y moneda. La prueba comercial productiva controlada quedó completada y verificada el 11/09/2026.

Las rutas históricas `POST /checkout/orders`, `POST /checkout/subscriptions` y
`POST /checkout/checkout-pro` permanecen únicamente como compatibilidad
controlada y no crean operaciones ni llaman a Mercado Pago; responden `410
GONE`. Las referencias a `/preapproval` y a eventos recurrentes en esta
sección son históricas y no describen el flujo activo.

---

### COMPONENTE 2: Types

#### [MODIFY] `types/database.types.ts`

Agregar nuevos campos a `DentistaRow`:

```typescript
export interface DentistaRow {
  id: string;
  id_telegram: number;
  nombre: string;
  clinica: string;
  telefono?: string | null;
  // --- Multitenant ---
  email?: string | null;
  telefono_display?: string | null;
  direccion?: string | null;
  ciudad?: string | null;
  pais?: string | null;
  moneda?: string | null;           // 'PEN', 'USD', 'CLP', etc.
  plan?: 'free' | 'pro';
  suscripcion_estado?: 'activo' | 'cancelado' | 'expirado';
  suscripcion_expiracion?: string | null;
  onboarding_completo?: boolean;
  fecha_registro: string;
}
```

Nueva interface `PagoRow` y campo `dentista_id` opcional en `CatalogoServicioRow`.

#### [MODIFY] `types/clinical.types.ts`

Agregar símbolo de moneda al DTO de cotización:

```typescript
export interface CotizacionCalculadaDTO {
  // ... campos existentes ...
  moneda: string;       // 'PEN', 'USD', etc.
  simbolo_moneda: string;  // 'S/', '$', 'CLP$', etc.
}
```

---

### COMPONENTE 3: Config

#### [MODIFY] `config.ts`

Agregar variables de entorno para suscripción y pasarela:

```typescript
export interface AppConfig {
  // ... existentes ...
  prepaidPassPricesPen?: {             // pass_1m, pass_3m, pass_6m y pass_1y
    pass_1m: number;                   // S/99 por 30 días
    pass_3m: number;                   // S/274 por 90 días
    pass_6m: number;                   // S/524 por 180 días
    pass_1y: number;                   // S/999 por 365 días
  };
  trialQuotations?: number;               // 30 emisiones durante la prueba
  paymentProvider?: 'mercado_pago';
}
```

---

### COMPONENTE 4: Services

#### [MODIFY] `services/supabase.service.ts`

**Cambios en métodos existentes:**
- `getOrCreateDentista()` → tras crear dentista nuevo, llama a RPC `clonar_catalogo_para_dentista(id)`.
- `getCatalogoServicios()` → firma: `getCatalogoServicios(dentistaId: string)` — filtra por `dentista_id = dentistaId`.

**Nuevos métodos:**

```typescript
// Actualizar precio de un servicio del catálogo propio
updatePrecioServicio(dentistaId: string, codigo: string, nuevoPrecio: number): Promise<void>

// Agregar un servicio nuevo al catálogo del dentista
addServicioAlCatalogo(dentistaId: string, servicio: Partial<CatalogoServicioRow>): Promise<CatalogoServicioRow>

// Activar/desactivar un servicio del catálogo
toggleServicio(dentistaId: string, codigo: string, activo: boolean): Promise<void>

// Actualizar perfil del dentista
updateDentistaProfile(dentistaId: string, fields: Partial<DentistaRow>): Promise<DentistaRow>

// Registrar evento idempotente recibido de la pasarela
registrarEventoPago(evento: PaymentEventDTO): Promise<PagoRow>

// Activar o extender la suscripción después de un pago confirmado
activarSuscripcionDesdePago(pagoId: string): Promise<void>
```

#### [IMPLEMENTED] Contrato de suscripciones en `mini-app-api` y `mercadopago-webhook`

**Gestión de ciclo de vida de suscripciones:**

```typescript
export class SubscriptionService {
  static crearCheckout(dentista: DentistaRow, planId: string): Promise<string>
  static procesarWebhookFirmaValida(payload: Uint8Array, signature: string): Promise<void>
  static aplicarEventoIdempotente(evento: PaymentEventDTO): Promise<void>
  static obtenerEstado(dentistaId: string): Promise<SubscriptionStatusDTO>
}
```

#### [MODIFY] `services/openai.service.ts`

No agregar métodos de IA para validar pagos. La confirmación debe provenir del webhook firmado de la pasarela.

#### [MODIFY] `services/pricing.service.ts`

- `calcularCotizacion()` recibe `moneda: string` del perfil del dentista.
- Helper `getSimboloMoneda(moneda: string): string` → `{ PEN: 'S/', USD: '$', CLP: 'CLP$', ... }`.

#### [MODIFY] `services/pdf.service.ts`

- Header: mostrar `dentista.telefono_display` y `dentista.ciudad` si están configurados.
- Footer: reemplazar `'PEN (S/)'` hardcodeado por `dentista.moneda` y símbolo dinámico.
- Usar `simbolo_moneda` del DTO en lugar de `S/` hardcodeado.

---

### COMPONENTE 5: Bot

#### [MODIFY] `bot.ts`

**Flujo `/start` actualizado:**
- Dentista nuevo → crea perfil + clona catálogo + envía mensaje de bienvenida con prompt a `/configurar`.
- Dentista existente → saludo normal.

**Comando `/configurar` (nuevo):**
Mini-wizard secuencial para onboarding:
```
/configurar
  Bot: "¿Cómo se llama tu consultorio o clínica?"
  Dentista: "Consultorio Dr. Gómez"
  Bot: "¿Cuál es tu teléfono de contacto (aparecerá en el PDF)?"
  Dentista: "999 123 456"
  Bot: "¿En qué ciudad trabajas?"
  Dentista: "Lima"
  Bot: "¿Con qué moneda trabajas? (PEN, USD, etc.)"
  Dentista: "PEN"  ← default sugerido
  Bot: "✅ Perfil configurado. Ya puedes dictar cotizaciones."
```
Implementado con estado conversacional simple (flag `onboarding_completo`).

La edición de precios se realiza desde la Mini App, con aislamiento por dentista. No se expone un comando `/precios` en Telegram.

**Comando `/miperfil` (nuevo):**
Muestra nombre, clínica, teléfono, ciudad, moneda, plan actual y fecha de expiración si aplica.

**Comando `/suscripcion` (compatibilidad de interfaz):**
```
/suscripcion   → muestra estado actual del plan
               → si no tiene un pase activo, muestra instrucciones para elegir
                 un pase prepago y renovarlo manualmente.
```

**Retorno desde la pasarela (flujo prepago):**
- El usuario inicia el checkout desde Telegram o la Mini App.
- La pasarela confirma el pago exclusivamente mediante webhook firmado.
- El backend registra el evento una sola vez usando `provider_event_id`.
- Solo un pago aprobado activa o extiende el acceso; pagos pendientes,
  rechazados, cancelados o reembolsados no conceden acceso.

**Propagación de `dentistaId` en flujos existentes:**
- `procesarYResponderCotizacion()` pasa `dentista.id` a `getCatalogoServicios()`.
- `PricingService.calcularCotizacion()` recibe `dentista.moneda`.

---

### COMPONENTE 6: Config y entorno

#### [MODIFY] `.env.example`

```bash
# Suscripción (valores comerciales vigentes y configurables)
MERCADOPAGO_ENVIRONMENT=test
MERCADOPAGO_PASS_1M_PRICE_PEN=99
MERCADOPAGO_PASS_3M_PRICE_PEN=274
MERCADOPAGO_PASS_6M_PRICE_PEN=524
MERCADOPAGO_PASS_1Y_PRICE_PEN=999
SUBSCRIPTION_TRIAL_QUOTATIONS=30

# Pasarela activa: Checkout Pro de Mercado Pago Perú
MERCADOPAGO_CHECKOUT_PRO_PUBLIC_KEY_TEST=
MERCADOPAGO_CHECKOUT_PRO_ACCESS_TOKEN_TEST=
MERCADOPAGO_CHECKOUT_PRO_WEBHOOK_SECRET_TEST=
MERCADOPAGO_CHECKOUT_PRO_PUBLIC_KEY_PROD=
MERCADOPAGO_CHECKOUT_PRO_ACCESS_TOKEN_PROD=
MERCADOPAGO_CHECKOUT_PRO_WEBHOOK_SECRET_PROD=
MERCADOPAGO_WEBHOOK_URL=https://<project-ref>.supabase.co/functions/v1/mercadopago-webhook
```

---

## Flujo completo del nuevo usuario

```
1. /start
   └─ Crea dentista en DB
   └─ Clona el catálogo oficial inicial → catálogo propio editable
   └─ "Bienvenido. Usa /configurar para personalizar tu perfil y el PDF."

2. /configurar (wizard)
   └─ Guarda: clinica, telefono_display, ciudad, moneda
   └─ onboarding_completo = true

3. Dicta cotización (texto/voz)
   └─ getCatalogoServicios(dentista.id) → usa SUS precios
   └─ PDF generado con SU nombre, clínica, teléfono y moneda

4. Mini App → editar precio de PROFILAXIS
   └─ Actualiza solo su catálogo
   └─ El catálogo plantilla (NULL) no cambia

5. /suscripcion
   └─ Bot muestra el estado actual y el acceso a los pases prepago

6. Dentista completa el pago en la pasarela
   └─ La pasarela envía un webhook firmado
   └─ El backend valida firma, importe, moneda, plan y tenant
   └─ El evento se procesa una sola vez
   └─ Si es exitoso: activa o extiende la suscripción y notifica
```

---

## Archivos a crear/modificar

| Archivo | Acción | Descripción |
|---|---|---|
| `supabase/migrations/20260821073000_catalogo_por_dentista.sql` | APPLIED | Schema multitenant + `canal_origen` + función RPC |
| `supabase/migrations/20260825000154_suscripciones_y_pagos_culqi.sql` | APPLIED | Suscripciones, pagos e idempotencia base |
| `supabase/migrations/20260825000508_endurecer_suscripciones_pagos.sql` | APPLIED | RLS y endurecimiento de funciones comerciales |
| `supabase/migrations/20260825014620_cambiar_proveedor_pago_mercado_pago.sql` | APPLIED | Mercado Pago como proveedor inicial |
| `supabase/migrations/20260825233621_comercial_roles_exenciones.sql` | APPLIED | Roles de acceso, estado exenta y RPC comercial |
| `supabase/migrations/20260825234147_asignar_roles_comerciales.sql` | APPLIED | Administrador y Tenant Piloto A exentos |
| `types/database.types.ts` | MODIFY | Nuevos campos DentistaRow, PagoRow, canal_origen |
| `types/clinical.types.ts` | MODIFY | Agregar `simbolo_moneda` al DTO |
| `config.ts` | MODIFY | Variables de suscripción y pasarela |
| `services/supabase.service.ts` | MODIFY | Queries tenant-aware + nuevos métodos + reporte |
| `supabase/functions/mini-app-api/index.ts` | APPLIED | Preference API para pases prepago y rutas recurrentes legacy controladas |
| `supabase/functions/mercadopago-webhook/index.ts` | APPLIED | Webhooks firmados de pagos únicos e idempotencia; eventos recurrentes históricos no-op |
| `services/openai.service.ts` | NO MODIFICAR | No participa en la confirmación de pagos |
| `services/pricing.service.ts` | MODIFY | Moneda dinámica |
| `services/pdf.service.ts` | MODIFY | Usar perfil extendido del dentista |
| `bot.ts` | MODIFY | Nuevos comandos + handler imagen + `/reporte` |
| `scripts/seed_test_data.ts` | NEW | Genera dentistas y cotizaciones simuladas para testing |
| `.env.example` | MODIFY | Variables nuevas |

---

### COMPONENTE 7: Reportes

#### `/reporte` — Resumen mensual bajo solicitud

Entregado como **mensaje de texto formateado** en Telegram (más rápido de leer en móvil):

```
📊 REPORTE — Agosto 2026
━━━━━━━━━━━━━━━━━━━━━
📋 Cotizaciones generadas: 23
✅ Confirmadas (PDF): 18
❌ Canceladas: 2
⏳ Pendientes: 3

💰 Valor total confirmado: S/ 4,850.00
📈 Promedio por cotización: S/ 269.00

🦷 Servicio más cotizado: Profilaxis (8 veces)
🏆 Servicio más rentable: Corona de Zirconio (S/ 1,800)

📅 Período: 01/08/2026 – 20/08/2026
```

Implementado con query agregada en `supabase.service.ts` → `getReporteMensual(dentistaId, mes, año)`.

#### Script de datos simulados

**`scripts/seed_test_data.ts`** — genera datos de prueba para un dentista específico:
- N cotizaciones aleatorias en los últimos 30 días
- Servicios del catálogo del dentista, cantidades y descuentos variados
- Estados mixtos (pendiente, confirmado, cancelado)
- Permite testear el reporte mensual sin esperar datos reales

```bash
# Uso
deno run --allow-env --allow-net scripts/seed_test_data.ts --dentista-id=<UUID> --n=20
```

---

## Flujo completo del nuevo usuario

```
1. /start
   └─ Crea dentista en DB
   └─ Clona el catálogo oficial vigente → catálogo propio editable
   └─ "Bienvenido. Usa /configurar para personalizar tu perfil y el PDF."

2. /configurar (wizard)
   └─ Guarda: clinica, telefono_display, ciudad, moneda
   └─ onboarding_completo = true

3. Dicta cotización (texto/voz)
   └─ getCatalogoServicios(dentista.id) → usa SUS precios
   └─ canal_origen = 'telegram_bot' guardado en cotización
   └─ PDF generado con SU nombre, clínica, teléfono y moneda

4. Mini App → editar precio de PROFILAXIS
   └─ Actualiza solo su catálogo
   └─ El catálogo plantilla (NULL) no cambia

5. /suscripcion
   └─ Bot muestra estado y acceso a los pases prepago de la pasarela

6. Pago confirmado por webhook firmado
   └─ Se valida y persiste de forma idempotente
   └─ Se activa o extiende la suscripción
   └─ Se notifica al dentista

7. /reporte
   └─ Query agregada sobre cotizaciones del mes actual del dentista
   └─ Responde con resumen formateado en el chat
```

---

## Verification Plan histórico — 25/08/2026

> Esta checklist conserva el plan original de aceptación. No es la lista vigente
> de pendientes: el estado actual del release se mantiene en las secciones
> superiores de este documento.

### Checklist de aceptación

- [x] Nuevo dentista hace `/start` → recibe el catálogo oficial vigente clonado automáticamente
- [x] Mini App actualiza solo el catálogo del dentista autenticado
- [x] PDF generado muestra nombre de clínica, teléfono, ciudad y distrito del dentista
- [x] PDF muestra símbolo de moneda correcto según configuración del tenant
- [x] Cotización nueva tiene `canal_origen = 'telegram_bot'` en DB
- [x] Checkout creado con importe, moneda y plan correctos
- [x] Webhook firmado activa la suscripción una sola vez
- [x] Webhook duplicado no duplica el pago ni la extensión; el RPC devolvió
  `duplicado` y los contadores quedaron en una sola intención aprobada y un
  solo pago del proveedor
- [x] Webhook con firma inválida es rechazado; el endpoint desplegado devolvió
  HTTP 401 con `INVALID_SIGNATURE`
- [x] Pago fallido, cancelado o reembolsado no activa la suscripción; la suite
  de estados mantiene esos estados fuera de la rama aprobada
- [x] `/reporte` muestra el resumen mensual filtrado por dentista
- [x] Dentista existente conserva sus datos tras aplicar migraciones
- [x] Prueba directa de Luna devuelve HTTP 200 y JSON válido con la configuración activa
- [x] Pruebas unitarias de precios: 5/5 correctas
- [x] Flujo end-to-end de audio en Telegram verificado después de la estabilización de Luna

### Orden de ejecución

1. Migraciones SQL (`multitenant_schema.sql` + suscripciones/pagos Mercado Pago)
2. Types TypeScript (`database.types.ts`, `clinical.types.ts`)
3. `config.ts`
4. `services/supabase.service.ts`
5. Checkout/notificaciones Mercado Pago (Preference API; prueba productiva controlada completada el 11/09/2026)
6. `services/pricing.service.ts` + `services/pdf.service.ts`
7. `bot.ts` (comandos + handler imagen + `/reporte`)
8. `scripts/seed_test_data.ts`
9. `.env.example` + README

## Historial ejecutado — Plan UX/UI incremental — 27/08/2026

Este bloque conserva el plan histórico y su ejecución. Todos los bloques
enumerados en esta sección quedaron cerrados y sus criterios permanecen como
regresión visual. La mejora no modificó Telegram, audio, IA, precios, PDF,
aislamiento de tenants ni Mercado Pago; el estado actual se resume al inicio
de este documento.

Las siguientes mejoras del auditor quedan incorporadas al plan como unidades
separadas y verificables:

1. **Bloque 1b — Navegación móvil inferior:** mostrarla solo en pantallas
   pequeñas; conservar las pestañas superiores en escritorio; centralizar el
   cambio de vista; usar `aria-current`, teclado, safe area inferior y controles
   táctiles. Probar las cinco secciones en Telegram Web móvil y escritorio.
2. **Bloque 3b — CTA HTML robusto para pases:** mantener un único botón HTML de
   ancho completo y altura mínima de 48 px; no depender de `Telegram.MainButton`.
   Probar carga, apertura de Mercado Pago y ausencia de doble solicitud.
3. **Bloque 4b — Skeleton loaders:** añadir estados de carga básicos para
   catálogo, cotizaciones, reportes y pagos, con `aria-busy`, retiro garantizado
   en éxito o error y sin sustituir los estados vacíos. Probar conexión lenta,
   error y respuesta vacía.

Estas ampliaciones se aceptarán por ergonomía, accesibilidad, ausencia de
regresiones y evidencia visual, no por estimaciones de conversión o puntuaciones
de auditoría. Cada unidad requiere pruebas, commit exclusivo, push,
verificación remota, despliegue y smoke test de audio hasta PDF antes de avanzar.
No deben introducir lógica comercial duplicada, cambios de API ni nuevas promesas
de medios de pago.

### Estado de ejecución UX/UI

- [x] Línea base técnica y smoke audio → resumen → PDF.
- [x] Bloque 1 — tema, accesibilidad base y cabecera compacta en Telegram.
- [x] Bloque 1b — navegación móvil inferior.
- [x] Bloque 2 — catálogo, perfil, protección de cambios y navegación clínica.
- [x] Bloque 3 — presentación accesible de pases prepago.
- [x] Bloque 3b — CTA HTML único, robusto y multiplataforma.
- [x] Bloque 4 — consistencia, reportes, estados vacíos y formatos localizados.
- [x] Bloque 4b — skeleton loaders con soporte para reduced motion.
- [x] Bloque 5 — regresión final, documentación y cierre.

Commits UX/UI ejecutados en orden: `aefcd6a`, `8046061`, `ad39d50`,
`a7a4b09`, `c91e80c`, `6c8f2cc` y `1c82334`. Cada uno fue enviado a
`origin/main`, verificado contra el remoto y desplegado en Vercel; los smoke
tests posteriores fueron confirmados como `PASS`.

### Mejora Design System y tarifario

Se consolidaron las reglas CSS duplicadas de la Mini App en tokens únicos,
incluyendo la reserva de navegación móvil, estados disabled, contraste del
icono de aviso y la separación explícita entre identidad de Mini App y
personalización histórica del PDF. El tarifario HTML oficial se alineó con la
identidad azul, espaciado compacto, precios semánticos y `scope="col"`. El
generador operativo `pdf-lib` no fue sustituido ni se modificó su lógica.

El smoke test final fue confirmado por el usuario como `PASS`: Telegram Web
abrió el bot, se envió el audio de prueba y el flujo llegó hasta la entrega del
PDF. Los artefactos de auditoría y los audios permanecen fuera de Git.

La comprobación automatizada de esta sesión queda documentada así: `deno
check` requiere ejecutarse sin flags de permisos; `deno test` no pudo leer una
entrada del caché local de Deno por un bloqueo de permisos del sistema, y
`deno fmt --check` reporta archivos históricos no formateados. Ninguno de esos
diagnósticos modificó el código funcional ni invalida el smoke test confirmado;
deben resolverse en el entorno de CI antes de usarlos como criterio automático
de cierre.

### Cierre UX/UI y rollback

La Mini App conserva el flujo funcional de Telegram, audio, IA, cálculo,
PDF, pases prepago y aislamiento por tenant. La capa UX/UI añade tema de
Telegram con fallback de marca, safe areas, navegación inferior móvil,
selección accesible de pases con un único CTA HTML, formatos localizados,
estados vacíos y placeholders de carga.

Ante una regresión, identificar el commit del bloque afectado y revertirlo o
promover en Vercel el despliegue anterior `READY`; después ejecutar la
regresión y el smoke test completo antes de continuar. No borrar auditorías ni
audios locales durante el rollback.

### Mantenimiento UX/UI posterior — 28/08/2026

- [x] Corregir la carga de Reportes al volver a la pestaña: una respuesta
  fallida no queda registrada como válida y el usuario puede reintentar.
- [x] Restablecer el scroll al inicio al cambiar de vista para evitar que una
  sección herede la posición de desplazamiento de otra.
- [x] Actualizar `DESIGN.md` y README con las reglas de navegación y frescura
  de datos.

El cambio quedó publicado en `bc9987b` y conserva el rango de fechas, los
contratos backend y el aislamiento por tenant. La verificación automatizada de
este cambio pasó: 43 pruebas, comprobación sintáctica de `public/app.js`,
`deno check` de las tres Edge Functions y `git diff --check`. La validación
visual en Telegram del despliegue debe confirmarse después de reabrir la Mini
App desde `/start`.

### Pulido de Reportes — 28/08/2026

- [x] Estandarizar el subtítulo de la tarjeta Demanda con un token explícito de
  `16px` e interlineado controlado.
- [x] Simplificar el contador de demanda a “solicitudes” y compactar el espacio
  interno de la tarjeta sin modificar los datos.
- [x] Ajustar el título y las filas de la tarjeta Demanda mediante tokens
  explícitos de tipografía y espaciado.
- [x] Normalizar la escala tipográfica transversal y documentar las variantes
  de tarjetas `standard`, `report`, `form` y `payment`.
- [x] Separar el conteo secundario de Demanda del tamaño de las métricas y
  alinearlo verticalmente con el nombre del tratamiento.
- [x] Corregir el override variable de títulos de sección y formalizar las
  excepciones tipográficas móviles y del selector de archivo.

### Estabilización frontend — 29/08/2026

- [x] Añadir contrato ESM de dinero con valor crudo, límites inclusivos y
  pruebas de round-trip para PEN y formatos inválidos.
- [x] Añadir requests con timeout por operación, cancelación distinguible y
  protección de reportes contra respuestas fuera de orden.
- [x] Liberar Blob URLs de origen y preview, restaurando el preview conocido si
  la subida no puede confirmarse.
- [x] Aplicar debounce de búsqueda, `DocumentFragment`, contador accesible y
  posición ARIA en pases y paletas.
- [x] Retirar SDK de Mercado Pago no utilizado, `innerHTML` estático y código
  muerto comprobado; no se hizo consolidación CSS riesgosa sin evidencia.
- [x] Versionar assets frontend durante el build y documentar el flujo
  frontend-only en `AGENTS.md` (el repositorio usa este nombre exacto).

El track de pruebas del endpoint backend y la auditoría histórica de precios
quedan separados y no se modifican en este release frontend-only.

### Track diferido cerrado

- [x] Añadir pruebas de contrato al PATCH de precio en `mini-app-api`:
  rechazar cero, negativos, `NaN`, valores superiores a `100000` y servicios
  pertenecientes a otro tenant (`ec3ca12`).
- [x] Cerrar la revisión manual de candidatos históricos de precios. La
  comparación inicial del 04/09/2026 fue solo de lectura y detectó 160 nombres
  que requerían revisión semántica. Esa cifra ya fue resuelta en la revisión
  interactiva y no representa pendientes actuales. La tabla administrativa
  conserva las decisiones históricas sin registros `pendiente`; los duplicados
  e inválidos permanecen fuera del catálogo operativo. La diferencia
  `Reposición de Contención` S/30 frente a `Reposición de contención` S/180
  quedó rechazada por decisión del propietario; se conserva únicamente la
  variante operativa de S/180.
- [x] Mantener una prueba de regresión del wiring de fechas explícitas en
  `America/Lima` junto con las pruebas existentes de `time.ts` (`d2e9126`).

El smoke de Telegram del release de recuperación del panel se ejecuta después
del despliegue y debe registrar transcripción, extracción, cálculo, confirmación
y PDF. La validación comercial de Mercado Pago permanece en su track separado.

### Fuente canónica y baseline de auditorías

El estado vigente de DentoBot se audita contra `origin/main`, no contra una
copia local potencialmente atrasada. El flujo obligatorio es:
`origin/main → actualizar C:\\dev\\personal\\dentobot-mvp → verificar SHA y
worktree limpio → auditoría → respuesta`.

Cada informe debe incluir repositorio, rama, SHA exacto verificable, fecha y
hora de `America/Lima` y estado del worktree. Los informes sin SHA verificable
se consideran no concluyentes hasta ser revalidados contra `origin/main`.
Los informes sobre commits anteriores se conservan como auditorías históricas.

El baseline oficial de cada nueva ronda es el SHA de `origin/main` obtenido
inmediatamente después de sincronizar la laptop. Ese SHA debe quedar registrado
en la metadata del informe y en el cierre de la revisión. La laptop es un
entorno de auditoría, no una fuente alternativa de verdad.

El estado vigente del producto es **DentoBot — Producción piloto**. “MVP” se
conserva únicamente como referencia histórica de la etapa inicial.

## Cierre del catálogo operativo — 04/09/2026

El catálogo operativo del dentista se define como la lista privada visible en
la Mini App y usada por el bot para cotizar. La verificación de Supabase dejó
establecido el siguiente baseline:

- **245 servicios activos y visibles** en la Lista de precios.
- **0 servicios inactivos** dentro del catálogo privado del dentista.
- La plantilla global es una fuente interna distinta y no representa lo que
  el dentista ve en su panel.
- Los registros históricos de Dentalink y sus decisiones viven en la tabla de
  auditoría; no forman parte del catálogo operativo.

Este catálogo de **245 servicios** queda cerrado como referencia operativa.
No se importarán automáticamente nuevos registros ni se activarán servicios
legacy. Cualquier alta, baja o cambio posterior requerirá una decisión
explícita y una verificación del contador visible.

## Recuperación manual del panel — 08/09/2026

La recuperación de sesión quedó implementada y desplegada en el commit
`e3885c6`:

- el teclado nuevo usa `🔄 Reiniciar DentoBot` y conserva compatibilidad con
  `🦷 Iniciar DentoBot`;
- una respuesta `401` muestra una tarjeta visible de sesión vencida y mantiene
  bloqueados búsqueda, filtros, tabla y creación de procedimientos;
- los errores de red o `5xx` tienen un solo reintento automático y después una
  acción manual `Reintentar`;
- no se modifican endpoints, autenticación, vigencia de 24 horas, base de
  datos, pagos ni cálculo clínico.

El smoke test de Telegram quedó completado después del despliegue funcional
`e3885c6` (la documentación se actualizó posteriormente en
`d8c0463ae0249401eac01106248207552cbcdb67`):

- [x] `🔄 Reiniciar DentoBot` generó una nueva bienvenida y permitió abrir el
  panel con un token nuevo.
- [x] El panel mostró `245` servicios oficiales. Mostró además `1` servicio
  personalizado preexistente del tenant; el smoke test no creó, eliminó ni
  modificó ese registro. Por eso el valor observado no es `0`.
- [x] El audio `audio_prueba_cotizacion.ogg` se envió como archivo; los
  controles de reproducción visibles aumentaron exactamente de `3` a `4`.
- [x] Se verificaron transcripción, extracción clínica y cálculo determinista:
  paciente `Prueba Audio Uno`, subtotal y total de `S/100.00`.
- [x] Se confirmó la cotización y se entregó
  `Presupuesto_Prueba_Audio_Uno.pdf` con el mensaje de éxito.
- [x] No se eliminaron mensajes de prueba.

Resultado del smoke: `PASS`. La validación comercial de Mercado Pago permanece
en su track separado.

## Estado consolidado para futuras auditorías — 08/09/2026

Esta sección resume qué debe considerarse vigente al revisar el repositorio:

- **Pagos:** solo pases prepago de pago único con Preference API; la renovación
  es manual. No se inicia `/preapproval`.
- **IA y catálogo:** texto, audio y correcciones usan únicamente nombres activos
  del tenant. Los procedimientos personalizados pertenecen solo a su tenant,
  y el precio se resuelve fuera de OpenAI mediante matching determinista.
- **UX/UI:** el selector sigue siendo nativo de cada plataforma por decisión de
  robustez. No se añade `field-sizing`, una flecha CSS personalizada ni
  `Telegram.MainButton`; el CTA de pagos es un único botón HTML.
- **Auditoría Dentalink:** los registros administrativos, duplicados e
  inválidos son evidencia histórica y no forman parte del catálogo activo. Toda
  incorporación debe ser aditiva, inactiva inicialmente y trazable.
- La auditoría histórica reversible de precios está cerrada administrativamente.
  Las pruebas de contrato del PATCH y la regresión explícita de fechas en
  `America/Lima` también están cerradas (`ec3ca12` y `d2e9126`). Los registros
  históricos no modifican el catálogo operativo sin una decisión explícita.
- **Fuente de verdad:** antes de aceptar una auditoría o cambio, sincronizar la
  laptop con `origin/main` y registrar SHA, rama, hora de `America/Lima` y estado
  del worktree.

## Mejora de cotización PDF — 09/09/2026

- [x] Encabezado con `Dirección:` primero y `Celular:` debajo; el prefijo
  peruano no se muestra y el valor almacenado permanece intacto. El logo usa
  un área amplia y conserva la proporción original de imágenes cuadradas y
  rectangulares.
- [x] Doctor(a), Paciente, precios unitarios y subtotales conservan su función;
  los importes se alinean a la derecha.
- [x] Subtotal, descuento y total usan texto negro y una escala común; el total
  se distingue con negrita y separación neutral.
- [x] Nombres largos se envuelven y las cotizaciones extensas continúan en
  varias páginas con encabezado de tabla repetido y pie numerado.
- [x] Las observaciones clínicas dejaron de capturarse en el flujo activo y ya
  no aparecen en el resumen de Telegram ni en el PDF. No se eliminaron datos
  históricos ni columnas existentes.
- [x] Fechas del PDF individual se formatean en la zona horaria
  `America/Lima`.

La verificación incluyó cotizaciones de 1, 2, 10 y 40 procedimientos; el caso
de 40 procedimientos generó tres páginas con el modelo Aire activo. También se renderizaron las páginas y
se comprobó que no aparecieran `Observaciones clínicas`, `Obs:` ni los textos de
observación de compatibilidad histórica.

## Integración del diseño Editorial Premium · Aire — 10/09/2026

- [x] Se aprobó el modelo `Editorial Premium · Aire` con logo cuadrado como
  diseño activo de la cotización individual.
- [x] Se integró el renderer Aire en `PDFService.generarCotizacionPDF` sin
  modificar el cálculo determinista, el catálogo, Telegram, pagos ni el
  informe mensual.
- [x] Se conservaron logos personalizados y se añadieron Inter Regular y
  Inter Semibold como recursos embebidos del PDF.
- [x] Las fuentes Inter se incrustan con `subset: true` para conservar los
  caracteres realmente usados y reducir el tamaño del archivo; el cambio quedó
  registrado en `f119692` y fue enviado a `origin/main`.
- [x] La cotización usa una escala espacial base de 4 pt, encabezados de tabla
  repetidos, paginación compartida con la geometría renderizada y resumen
  financiero negro.
- [x] Se validaron las cuatro paletas configurables: `verde-esmeralda`,
  `azul-profesional`, `azul-marino` y `terracota`. Solo modifican los acentos
  visuales del PDF.
- [x] Se verificaron muestras de una página y una cotización extensa de 40
  procedimientos, incluyendo la última página y el resumen financiero.

La integración y la optimización de fuentes están implementadas en
`origin/main` (`f119692`) y quedaron verificadas en el entorno remoto mediante
el smoke test del 11/09/2026.

### Cierre del release PDF — 11/09/2026

- [x] Commit exclusivo creado y enviado a `origin/main`.
- [x] `deno check`, `git diff --check` y pruebas del renderer para 1, 2, 10 y
  40 procedimientos completados.
- [x] La salida con subsetting mantuvo acentos, símbolo `S/`, paginación,
  encabezados repetidos y alineación visual.
- [x] Desplegar únicamente `telegram-bot` en Supabase.
- [x] Ejecutar y registrar el smoke test Telegram → cotización → PDF con
  resultado `PASS`.

El cierre comercial de la prueba controlada quedó completado: se retiró la
excepción temporal de S/5, se restauró la política comercial operativa y se
conservó el procedimiento documentado de rollback.

### Excepción temporal para prueba productiva con Luis

- [x] Implementar una sobreescritura de precio server-side, limitada al tenant
  configurado, al pase `pass_1m`, al entorno `production` y a una fecha de
  expiración obligatoria.
- [x] Configurar temporalmente las variables en Supabase Secrets: activar la
  excepción para el tenant de Luis, fijar S/5 y usar una expiración corta.
- [x] Cambiar temporalmente el estado comercial de Luis desde `exenta` a un
  estado actualizable por el webhook, conservar el valor original y dejar
  registrado el resultado para su restauración.
- [x] Crear la preferencia y confirmar el pago aprobado, validando firma, monto,
  moneda, tenant, aplicación única e idempotencia.
- [x] Retirar inmediatamente las variables temporales y restaurar la exención
  original de Luis; verificar que los cuatro precios comerciales vuelvan a ser
  S/99, S/274, S/524 y S/999.

## Higiene documental y de artefactos — 12/09/2026

- [x] README, DESIGN e implementation plan sincronizados con el flujo activo,
  los precios oficiales, el SHA auditado y el estado real de producción piloto.
- [x] `.env.example` corregido para no mostrar precios antiguos y para distinguir
  variables legacy de las credenciales activas de Checkout Pro.
- [x] Retirados el diagnóstico histórico de DeepSeek, el verificador local de
  credenciales y el fixture de audio antiguo no utilizado por el smoke actual.
- [x] El contrato de transcripción usa el fixture local documentado
  `audio_prueba_cotizacion.ogg`, que permanece fuera de Git.
- [x] Eliminados PDFs de muestras y salidas generadas locales; se conservaron
  evidencia de costos, tarifario oficial, logos, migraciones, credenciales
  locales ignoradas y metadatos de despliegue.

La limpieza no modifica datos de Supabase, migraciones históricas, contratos de
API, precios server-side, pagos, catálogo, IA, PDF operativo ni aislamiento por
tenant.
