# DentoBot — Architecture Decision Records

Un **Architecture Decision Record (ADR)** es un documento breve que registra
una decisión arquitectónica, el contexto que la motivó y sus consecuencias.
El equipo usa este estándar para conservar la memoria técnica del proyecto,
hacer explícitos los trade-offs y permitir que futuras auditorías distingan
entre comportamiento vigente, evidencia, legado y propuestas.

Los ADR no sustituyen al código ni a las migraciones. Una decisión marcada como
**Aceptado** describe el contrato elegido; su implementación debe verificarse
contra el SHA y el entorno desplegado. Si la implementación todavía es parcial,
el ADR lo indica expresamente en su contexto.

Las fechas individuales se formalizaron el **2026-09-13** porque el registro
fuente no asignaba una fecha independiente a cada decisión. No se debe
interpretar esa fecha como la fecha original de cada cambio histórico.

## Índice de decisiones

| ID | Título | Estado (Aceptado/Superado/Rechazado) | Fecha |
|---|---|---|---|
| [ADR-0001](0001-modelo-comercial-prepago.md) | Modelo comercial: pases prepago de pago único | Aceptado | 2026-09-13 |
| [ADR-0002](0002-precios-server-side.md) | Precios resueltos en el servidor | Aceptado | 2026-09-13 |
| [ADR-0003](0003-separacion-rol-estado-comercial.md) | Separar rol administrativo y estado comercial | Aceptado | 2026-09-13 |
| [ADR-0004](0004-baselines-catalogo.md) | Separar los baselines del catálogo | Aceptado | 2026-09-13 |
| [ADR-0005](0005-ia-extraccion-calculo-determinista.md) | IA para extracción y código para dinero | Aceptado | 2026-09-13 |
| [ADR-0006](0006-aliases-explicitos-matching.md) | Aliases explícitos para matching clínico | Aceptado | 2026-09-13 |
| [ADR-0007](0007-pdf-editorial-premium-aire.md) | PDF Editorial Premium · Aire con fuentes subsetted | Aceptado | 2026-09-13 |
| [ADR-0008](0008-reinicio-manual-telegram.md) | Reinicio manual de sesión en Telegram | Aceptado | 2026-09-13 |
| [ADR-0009](0009-rls-y-grants.md) | RLS y grants como defensa en profundidad | Aceptado | 2026-09-13 |
| [ADR-0010](0010-webhooks-verificacion-pagos.md) | Verificar pagos antes de conceder acceso | Aceptado | 2026-09-13 |
| [ADR-0011](0011-metricas-y-dashboard.md) | Instrumentación y dashboard administrativo | Aceptado | 2026-09-13 |
| [ADR-0012](0012-cambios-incrementales.md) | Cambios pequeños, reversibles y sin sobreoptimización | Aceptado | 2026-09-13 |
| [ADR-0013](0013-lease-recuperable-webhooks-telegram.md) | Lease recuperable para webhooks de Telegram | Aceptado | 2026-09-15 |
| [ADR-0014](0014-retencion-sin-purga-automatica.md) | Retención conservadora sin purga automática | Aceptado | 2026-09-15 |
| [ADR-0015](0015-clasificacion-evidencia-auditorias.md) | Clasificación de evidencia en auditorías | Aceptado | 2026-09-15 |
| [ADR-0016](0016-reembolsos-parciales-revision-manual.md) | Reembolsos parciales y estados ambiguos en revisión manual | Aceptado | 2026-09-15 |
| [ADR-0017](0017-reconciliacion-forward-only-migraciones.md) | Reconciliación forward-only del historial de migraciones | Aceptado | 2026-09-15 |
| [ADR-0018](0018-trial-y-onboarding-atomicos.md) | Trial y onboarding atómicos por tenant | Aceptado | 2026-09-16 |
| [ADR-0019](0019-entrega-pdf-reconciliable-telegram.md) | Entrega de PDF reconciliable sin reenvío ciego | Aceptado | 2026-09-16 |
| [ADR-0020](0020-observabilidad-dual-sentry-langfuse.md) | Observabilidad dual: Sentry para errores y Langfuse para IA | Aceptado | 2026-09-19 |

## Contexto operativo y evidencia

### Clasificación de la información

- **Vigente:** contrato o comportamiento que forma parte del sistema actual.
- **Evidencia:** observación comprobada en un SHA, Supabase o una prueba.
- **Histórico/legacy:** elemento conservado por trazabilidad que no representa
  el flujo activo.
- **Propuesto:** mejora aceptada para planificar, pero todavía no implementada.

Una auditoría debe separar estas categorías. Este índice y los ADR aportan
contexto, pero no invalidan un hallazgo que el código o el entorno confirmen.

### Observabilidad vigente

El código vigente usa Sentry para errores sanitizados de las cuatro Edge
Functions y Langfuse Cloud US para spans operativos de transcripción,
extracción y corrección. Ambas integraciones son opcionales y fail-open. No se
envían prompts, respuestas, audio ni datos clínicos identificables. El costo
real del dashboard sigue proviniendo de OpenAI Costs API y los tokens por
tenant de `ai_usage_events`; ADR-0020 documenta el alcance y sus límites.

### Estado vigente — cierre documental posterior al smoke — 16/09/2026

La fuente canónica sigue siendo `origin/main`, rama `main`. El runtime activo
del release verificado usa `telegram-bot` v199, `mini-app-api` v100,
`mercadopago-webhook` v68 y `admin-metrics` v6. El propietario confirmó como
`PASS` el flujo de audio hasta la entrega del PDF y el caso de texto con tres
procedimientos y múltiples opciones.

El cierre está registrado en
[`docs/release-manifest-20260916-phase4-runtime.md`](../release-manifest-20260916-phase4-runtime.md).
Las menciones posteriores a un smoke “pendiente” pertenecen a capturas
históricas tomadas antes de activar el runtime v199; no representan pendientes
actuales.

En el cierre integrado de la Fase 1, el header interno legacy basado en
`SUPABASE_SERVICE_ROLE_KEY` dejó de ser un mecanismo válido entre funciones.
Las referencias a esa compatibilidad en manifiestos anteriores son evidencia
histórica; el comportamiento vigente debe verificarse contra el SHA y el
runtime que se esté auditando.

### Revalidación histórica — evidencia capturada 15/09/2026

La evidencia de entrada corresponde a `origin/main`, rama `main`, SHA
`6ad8fde766290b402dacb0a79f4fde3a109b68e`; el release vigente de la Fase 2
es `16a023fb7a7ed737804a96a9dda2a61cd5a7dd53`. Las funciones remotas activas
verificadas son `telegram-bot` 198, `mini-app-api` 99,
`mercadopago-webhook` 68 y `admin-metrics` 5. El proyecto
Supabase `<project-ref>` registra 119 migraciones, mientras el checkout
contiene 56 archivos SQL. Esta diferencia queda documentada y no se interpreta
como deuda funcional sin clasificar cada entrada.

Las 14 tablas de `public` observadas tienen RLS habilitado y
`force_rls=false`; las RPC críticas consultadas tienen `EXECUTE` únicamente
para `service_role`. Supabase reportó un warning externo sobre protección de
contraseñas filtradas deshabilitada y nueve avisos informativos de índices sin
uso. Ninguno se convierte en cambio automático: el primero depende de si se
usa autenticación por contraseña y los segundos requieren carga real y
`EXPLAIN`.

Los smoke de audio y de texto con tres procedimientos terminaron en `PASS`
después del despliegue de la Fase 2. Esta fase incorporó
`mercadopago_payment_attempts`, la renovación segura de intenciones vencidas y
la revisión manual de reembolsos parciales o ambiguos. El receptor todavía conserva compatibilidad
temporal con el header interno antiguo porque el webview Mini App no fue
observable desde Telegram Web automatizado. El detalle reproducible de esta
captura está en
[`docs/release-manifest-20260915.md`](../release-manifest-20260915.md).

### Evidencia histórica — fases 5 y 6 — 15/09/2026

El código funcional de estas fases quedó integrado en `origin/main` como
`fe57fffef124b42342319646cc9c7df97eb0088d`. `mini-app-api` está activo en v100
y `admin-metrics` en v6. El dashboard independiente responde en
`https://panel.example.com/admin` mediante el deployment
`dpl_<redacted>`.

La Fase 5 activa paginación estable de reportes y rate limit para la edición de
precios. En esta captura histórica, el guard de audio de 8 MiB/60 segundos
estaba versionado, pero todavía no se había activado en `telegram-bot` porque
su paquete de producción con logo y fuentes embebidos superaba el límite de
revisión automática. La activación quedó resuelta posteriormente en v199; no
se omitió el control ni se publicó un paquete incompleto.

La Fase 6 muestra la edad y el estado de la última sincronización real de
Costs API de OpenAI; los tokens por tenant siguen siendo telemetría y no se
convierten en costos. La suite de este release terminó con 119 pruebas y 0
fallos, y CI terminó en `success` en el run `35053123928`. En la captura de
este release el smoke estaba pendiente; posteriormente el propietario
confirmó `PASS` para audio y texto tras la activación del runtime v199.

### Evidencia histórica — Fase 3 — 16/09/2026

La Fase 3 quedó integrada en `origin/main` mediante el commit
`43569269f0fa756b83e6fc0ed0b6091b0f7536e3`. El bot usa las RPC
`obtener_o_crear_dentista_onboarding` y `reclamar_cotizacion_emision_v3` para
agrupar onboarding, autorización del trial y reclamación de emisión dentro de
transacciones protegidas. La migración lógica
`20260915192509_atomic_trial_onboarding` ya estaba aplicada remotamente y solo
se incorporó su definición equivalente al checkout local; no se duplicó DDL ni
se reescribió `schema_migrations`.

La validación local terminó con 122 pruebas y 0 fallos y pasó `deno check`,
`node --check` y `git diff --check`. La versión remota de `telegram-bot` era
198 en la captura de esta fase porque la activación del paquete con assets
embebidos estaba limitada por la revisión automática de despliegue. El smoke
estaba pendiente en ese momento; después de la activación aprobada en v199, el
propietario confirmó `PASS` para audio y texto.

### Evidencia histórica de activación — Fase 4 — 16/09/2026

La Fase 4 quedó integrada en `origin/main` mediante el commit
`eb84ce46d623dc5ee30768b1b7f095f09d71263f`. El código conserva la máquina de
estados técnica de entrega por intento y usa el `message_id` de Telegram para
reconciliar una respuesta que no pudo registrarse completamente. Los rechazos
definitivos antes del envío liberan el intento; los timeouts, errores de red,
5xx y resultados ambiguos quedan en `entrega_incierta` sin reenvío automático.

Los datos dinámicos de paciente, procedimientos, piezas, perfil y reportes ya
no se envían con parseo Markdown. Los textos conservan literalmente
caracteres especiales y el formato visible no depende de escapar contenido
variable. El procedimiento operativo está en
[`docs/runbooks/pdf-delivery-reconciliation.md`](../runbooks/pdf-delivery-reconciliation.md).

No se aplicó una migración nueva. El checkout local conserva la definición en
`20260913235126_pdf_delivery_state.sql` y Supabase registra su equivalente
lógico aplicado como `20260913235817` (`pdf_delivery_state`). Tampoco se añadió
un endpoint público ni una cola distribuida. La suite local terminó con 126
pruebas y 0 fallos y pasó `deno check`, `node --check` y `git diff --check`.

La versión remota de `telegram-bot` quedó activa en 199 con el paquete completo
de assets embebidos. El hash remoto del bundle es
`97035c615573362ff673f51d85614ac5b57840d1fe35dd37a98d037ff4bde7a2`. En la
captura de activación el smoke seguía pendiente; el cierre posterior confirmado
por el propietario es `PASS` para audio y para texto con tres procedimientos y
múltiples opciones.

### Evidencia histórica — baseline anterior (no vigente)

La fuente canónica del código es `origin/main`, no una copia local. El baseline
funcional usado para esta migración documental fue:

- repositorio: `dentobot-mvp`;
- rama: `main`;
- SHA de la revalidación remota y del cierre técnico: `ec6d512`;
- fecha de revisión: 14/09/2026, zona horaria `America/Lima`;
- el worktree tenía cambios documentales y de limpieza del usuario, por lo que
  no se presentó como equivalente a `origin/main`.

Durante la fase de seguridad se aplicaron en Supabase, y luego se integraron en
Git, estas migraciones:

- `20260913023906_security_baseline_permissions.sql`;
- `20260913024204_security_baseline_policy_cleanup.sql`.

No modifican rutas HTTP, precios, pagos, IA, Telegram ni el PDF. Mantienen RLS,
revocan privilegios públicos innecesarios, restringen la RPC interna de pagos y
eliminan políticas de denegación duplicadas.

La evidencia de runtime consultada para esa fase fue:

| Edge Function | Versión remota | SHA desplegado |
|---|---:|---|
| `telegram-bot` | 189 | `c2864b5d05dc2e54e000640996b432d0ae8a6f1acd8b49646f0e75780c7fe2fa` |
| `mini-app-api` | 90 | `6a080db7753b7f38e46eeab7048396eb2e3bf23b1976384f6491c0aee19453f0` |
| `mercadopago-webhook` | 60 | `083563bbd3ea7d876f25913dcae39a7847103dc77f58eec03bc16774bfe1f10e` |

La fase de seguridad documental no redeployó Edge Functions; la tabla se
actualizó posteriormente con el runtime verificado después de los releases de
pagos y reconciliación. Las migraciones de permisos no cambiaron el código de
las funciones.

### Límites de la evidencia histórica (baseline anterior)

- La suite local terminó con 82 pruebas exitosas y `deno check` pasó para las
  tres Edge Functions.
- `git diff --check` pasó.
- El formateador conserva cinco diferencias de finales de línea en archivos
  existentes; no se reformatearon archivos ajenos para ocultar ese aviso.
- El asesor de seguridad de Supabase quedó sin lints después del hardening.
- La migración `20260913070940_add_foreign_key_indexes_for_audit_and_payments.sql`
  añadió índices a las cuatro claves foráneas detectadas por el asesor. El
  asesor conserva diecisiete avisos informativos de índices sin uso; requieren
  análisis con `EXPLAIN` y carga real, y no deben eliminarse automáticamente.
- El 14/09 se ejecutó `supabase db reset --local --no-seed` con Docker Desktop.
  Las 49 migraciones locales se aplicaron desde cero y la lista local/remota
  quedó alineada para esas 49 versiones. La consulta local no encontró tablas
  públicas sin RLS y las RPC críticas quedaron como `SECURITY DEFINER` con
  `search_path` controlado.
- El Storage local se excluyó porque la imagen disponible falla al buscar la
  migración interna `object-versioning-core`. Esa limitación impide validar el
  contenedor de Storage local, pero no invalida el reset del esquema ni el
  estado remoto. La migración de logos tiene ahora un guard para que el
  bootstrap de la base no dependa del orden de inicialización de Storage; la
  configuración del bucket queda declarada en `supabase/config.toml`.
- La instancia remota revalidada registra 112 entradas (111 nombres lógicos
  únicos) y el repositorio local contiene 49 archivos de migración. La
  diferencia histórica está cerrada y se detalla en
  [`docs/migration-history-reconciliation.md`](../migration-history-reconciliation.md):
  63 entradas remotas son auditoría/importación/reconciliación de Dentalink,
  no cambios funcionales pendientes. El historial remoto no se reescribió.
- No se ejecutó un smoke de Telegram para la fase documental/de permisos porque
  no hubo redeploy de una Edge Function; la validación funcional vigente sigue
  siendo la evidencia registrada en el baseline.

### Evidencia histórica — Fase 3 de pagos, 13/09/2026 (no vigente)

La evidencia más reciente de pagos está en `origin/main` en el commit
`c31b17d74176c16e32c5be800c9776963dcf9c70`. Se incorporó el ledger
`mercadopago_prepago_concesiones` y la RPC `revocar_pago_prepago`; no se hizo
backfill de pagos históricos. Un reembolso sin concesión conocida queda en
`revision_manual`, mientras que un reembolso de una concesión nueva revoca solo
ese intervalo y conserva compras posteriores.

Las migraciones remotas de esta fase son:

- `20260913210100_prepaid_grant_ledger.sql`;
- `20260913210524_prepaid_grant_ledger_hardening.sql`;
- `20260913210845_prepaid_grant_single_intent_guard.sql`;
- `20260913225353_reconcile_ai_usage_null_audio.sql`.

El webhook está desplegado como versión 60, con SHA
`083563bbd3ea7d876f25913dcae39a7847103dc77f58eec03bc16774bfe1f10e`, y
`verify_jwt=false`. `mini-app-api` está en la versión 90 y `telegram-bot` en la
189. La suite actual terminó con 82 pruebas, el asesor de seguridad no reporta
lints y el smoke posterior (audio único → extracción → cálculo → PDF) terminó
en `PASS`.

La prueba de reembolso real quedó ejecutada y autorizada el 13/09/2026. Se
reembolsó totalmente un pago productivo controlado de S/5.00 PEN con tarjeta
(identificador interno terminado en `6198`); Mercado Pago aprobó la devolución
y el webhook actualizó el pago y la intención a `reembolsado`.

El pago era anterior al ledger y el tenant era `exenta`, por lo que no existía
una concesión que revocar y el acceso permaneció sin cambios. La rama segura
aplicable fue revisión manual para pago histórico sin concesión: el sistema no
infiere fechas ni revoca acceso a ciegas. Los identificadores operativos quedan
en la base de datos para trazabilidad, sin secretos ni datos de tarjeta en los
documentos.

### Artefactos históricos

Al buscar en el repositorio pueden aparecer migraciones antiguas de Culqi,
`/preapproval`, columnas legacy de `dentistas`, referencias a otros modelos de
IA, informes sin SHA, audios, PDFs, capturas o propuestas de métricas. Se
conservan para trazabilidad, pero no representan endpoints, proveedores,
precios, reglas ni contratos activos sin evidencia adicional.

### Protocolo para futuras auditorías

Antes de analizar el sistema:

1. registrar remoto, rama, SHA exacto, fecha/hora de Lima y estado del worktree;
2. comparar el código con `origin/main` y revisar las migraciones aplicadas en
   Supabase;
3. separar observación de recomendación y marcar si el hallazgo es vigente,
   histórico o propuesto;
4. comprobar invariantes y contratos, no solo nombres de archivos;
5. no afirmar que una prueba pasó sin evidencia reproducible;
6. conservar los hallazgos aunque contradigan un ADR y abrir una corrección si
   el entorno real no coincide con la decisión documentada.

## Referencias

- [`AGENTS.md`](../../AGENTS.md): reglas de gobierno para agentes y smoke tests.
- [`README.md`](../../README.md): instalación, estado funcional y contratos.
- [`implementation_plan.md`](../../implementation_plan.md): fases y entrega.
- Los ADR de esta carpeta son la fuente canónica de decisiones arquitectónicas;
  no sustituyen la verificación del código ni del entorno desplegado.
