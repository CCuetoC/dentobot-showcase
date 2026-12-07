# Manifiesto de release — línea base 2026-09-15

**Estado:** histórico como línea base de entrada de la Fase 0; los releases
vigentes de esta fecha quedan registrados en las secciones de Fase 1 y Fase 2.

Este manifiesto congela la evidencia usada para iniciar el plan de mejoras
incrementales. Las auditorías posteriores deben comenzar por una nueva captura
de este mismo conjunto de datos y no reutilizar sus números sin revalidarlos.

## Identidad del release

| Campo | Valor |
|---|---|
| Repositorio | `https://github.com/CCuetoC/dentobot.git` |
| Rama auditada | `main` |
| SHA de entrada de la Fase 0 | `6ad8fde766290b402dacb0a79f4fde3a109b68e` |
| SHA de cierre documental de la Fase 0 | `eee6458` |
| SHA actual de `origin/main` tras la Fase 0 | `eee6458` |
| Fecha/hora de captura de entrada | `2026-09-15 12:51:03 -05:00` (`America/Lima`) |
| Fecha/hora de cierre documental | `2026-09-15 13:02:16 -05:00` (`America/Lima`) |
| Worktree al capturar la línea base | limpio |
| Proyecto Supabase | `<project-ref>` |
| Migraciones SQL locales | 56 archivos |
| Última migración SQL local | `20260915070129_operational_rate_limit_deny_policies` |
| Migraciones registradas remotamente | 119 entradas |

## Runtime remoto verificado

| Edge Function | Estado | Versión | SHA de artefacto desplegado |
|---|---|---:|---|
| `telegram-bot` | ACTIVE | 195 | `acaa1c3af2c7fe7345f120c69a25c55aa93192e6fdefe4e2dde527d0ad794ad1` |
| `mini-app-api` | ACTIVE | 95 | `6b62b24312c5bd5db7dfd0b8bf61d616a19ea091cff269592bbeddc71a9b0bef` |
| `mercadopago-webhook` | ACTIVE | 64 | `5151ef421bcce200e81e6481237cc492dbc6b8f57e398a0d61499097c4c64408` |
| `admin-metrics` | ACTIVE | 3 | `afbfd300758c33b98202cf8b181f9f6ff7c68abfcfbb81fa037547760faab5d4` |

Las tres funciones de backend público (`telegram-bot`, `mini-app-api` y
`mercadopago-webhook`) tienen `verify_jwt=false` por sus contratos actuales de
autenticación propia y webhook. `admin-metrics` conserva `verify_jwt=true`.

## Esquema, permisos e índices

- Las 14 tablas de `public` observadas tienen RLS habilitado y `force_rls=false`.
  El segundo valor es intencional: no se habilita `FORCE ROW LEVEL SECURITY`
  sin comprobar antes el efecto sobre el backend server-side.
- Las tablas sensibles tienen al menos una política RLS; la cantidad se
  verificó por tabla en Supabase.
- Las RPC críticas `aplicar_pago_prepago`, `obtener_acceso_suscripcion`,
  `reclamar_cotizacion_emision_v2`, `reclamar_update_telegram` y
  `revocar_pago_prepago` tienen `EXECUTE` únicamente para `service_role`.
- Existen las restricciones/índices únicos de
  `mercadopago_payment_intents.external_reference`,
  `mercadopago_payment_intents.payment_id` y
  `(dentista_id, checkout_idempotency_key)`.
- Los asesores remotos reportaron un warning de seguridad sobre protección de
  contraseñas filtradas deshabilitada y nueve avisos informativos de índices no
  usados. No se modifican en esta fase: requieren confirmar si el proveedor de
  autenticación por contraseña está activo y revisar carga real/`EXPLAIN`.

## CI, pruebas y smoke

- La ejecución de CI asociada exactamente al SHA de esta captura no pudo
  verificarse desde la API pública de GitHub en este entorno: el repositorio
  respondió `404` sin autenticación. No se presenta una ejecución distinta
  como evidencia de este SHA.
- La última evidencia versionada previa registra `DentoBot checks` en
  `success` para `789496a` y la verificación de migraciones desde cero en
  `success` (run `34940230013`). Es evidencia histórica, no una afirmación
  sobre una ejecución de `6ad8fde`.
- La suite local ejecutada para esta fase terminó en `102 passed, 0 failed`.
- `deno check` pasó para `telegram-bot`, `mini-app-api`,
  `mercadopago-webhook`, `admin-metrics`, `scripts/sync_openai_usage.ts` y
  `scripts/export_tenant_data.ts`; los entrypoints frontend validados con
  `node --check` también pasaron.
- El último smoke Telegram confirmado por el propietario del proyecto fue
  `PASS` el 15/09/2026. No se repite aquí porque esta fase no toca backend ni
  despliega funciones.

## Limitaciones de evidencia

- La lista remota de migraciones contiene 119 entradas, mientras el checkout
  contiene 56 archivos SQL. La diferencia no se interpreta automáticamente
  como deuda: debe separarse entre cambios funcionales aplicados, historial
  administrativo Dentalink y nombres que ya no tienen archivo local.
- Este manifiesto no autoriza editar `schema_migrations`, ejecutar `reset` en
  producción ni crear migraciones vacías. La reconciliación posterior será
  forward-only.
- Los números de filas, avisos de Supabase, versiones de funciones y estado de
  CI son evidencia con fecha. Un release posterior debe generar un manifiesto
  nuevo.

## Release de Fase 1 — seguridad interna y separación de entornos

Esta sección actualiza el estado operativo después de desplegar la firma HMAC
entre `mini-app-api` y `telegram-bot`, y la política explícita de entornos de
Mercado Pago. La compatibilidad temporal con el header interno antiguo sigue
presente en el receptor y no se considera cerrada hasta probar el webview de la
Mini App de extremo a extremo.

| Campo | Valor |
|---|---|
| SHA de `origin/main` | `cc78691` |
| Fecha de integración | `2026-09-15` (`America/Lima`) |
| Rama de trabajo | `codex/phase1-internal-auth` |
| Worktree después del push | limpio |
| Migraciones nuevas | ninguna |
| Suite local | `102 passed, 0 failed` |
| Smoke de audio | `PASS`: extracción, cálculo, confirmación y PDF entregado |
| Smoke de texto | `PASS`: 3 procedimientos, piezas múltiples, descuento y PDF entregado |
| Limitación | webview Mini App no observable desde Telegram Web automatizado; compatibilidad legacy conservada |

### Runtime remoto después de Fase 1

| Edge Function | Estado | Versión | SHA de artefacto desplegado |
|---|---|---:|---|
| `telegram-bot` | ACTIVE | 197 | `7e29506964b3acee5f2a95f6f93b573cfed35d529bb5e42c66f4b304f8f473c1` |
| `mini-app-api` | ACTIVE | 97 | `26c7301bd9fa53aa8e562832240880ea057d3503fce167a3ac02b8cbf35fa75d` |
| `mercadopago-webhook` | ACTIVE | 66 | `7f8a05dcf5de9ea650931d6c224d828ccb0ef0df74afeda9610c49375c6e5711` |
| `admin-metrics` | ACTIVE | 4 | `afbfd300758c33b98202cf8b181f9f6ff7c68abfcfbb81fa037547760faab5d4` |

### Cambios verificables

- `mini-app-api` firma el cuerpo canónico de entrega de PDF con
  `DENTOBOT_INTERNAL_HMAC_SECRET`; no envía `SUPABASE_SERVICE_ROLE_KEY` como
  credencial interna.
- `telegram-bot` valida timestamp, firma, UUIDs, tenant y usuario de Telegram.
- Mercado Pago distingue `live_mode=true` productivo de notificaciones de
  prueba, exige simulador explícito para estas últimas y rechaza timestamps de
  firma con más de cinco minutos.
- Las credenciales permanecen server-side y no aparecen en este manifiesto,
  logs ni frontend.

## Release de Fase 2 — correcciones financieras de Mercado Pago

Esta sección registra el release validado después de permitir renovaciones para
suscripciones vencidas, conservar intentos no aprobados y aplicar reembolsos
parciales o ambiguos mediante revisión manual. La migración fue forward-only:
no se reescribió `schema_migrations`, no se ejecutó `reset` sobre producción y
no se crearon migraciones vacías para copiar historial antiguo.

| Campo | Valor |
|---|---|
| SHA de `origin/main` | `16a023fb7a7ed737804a96a9dda2a61cd5a7dd53` |
| Fecha de integración | `2026-09-15 14:13 -05:00` (`America/Lima`) |
| Rama de trabajo | `codex/phase2-payments` |
| Worktree después del push | limpio |
| Migración aplicada | `20260915180500_payment_attempts_and_checkout_retry.sql` |
| Secret operativo | `MERCADOPAGO_CHECKOUT_ENABLED=true` (sin valores sensibles) |
| Suite local | `111 passed, 0 failed` |
| `deno check` | `mini-app-api` y `mercadopago-webhook`: `PASS` |
| `git diff --check` | `PASS` |
| Smoke de audio | `PASS`: audio, extracción, cálculo, confirmación y PDF entregado |
| Smoke de texto | `PASS`: 3 procedimientos, piezas múltiples, descuento y PDF entregado |

### Runtime remoto después de Fase 2

| Edge Function | Estado | Versión | SHA de artefacto desplegado |
|---|---|---:|---|
| `telegram-bot` | ACTIVE | 198 | `7e29506964b3acee5f2a95f6f93b573cfed35d529bb5e42c66f4b304f8f473c1` |
| `mini-app-api` | ACTIVE | 99 | `3527261dd7cd3f587c73f8a2163a49645cf30a7aa07ddde9c78ce21aa87102dc` |
| `mercadopago-webhook` | ACTIVE | 68 | `58e93e5fa7f57c2644b433f1da57eaf0e24901af3988ca937d5c64567affb8af` |
| `admin-metrics` | ACTIVE | 5 | `afbfd300758c33b98202cf8b181f9f6ff7c68abfcfbb81fa037547760faab5d4` |

### Resultado y limitaciones

- `mercadopago_payment_attempts` quedó protegida con RLS y permisos exclusivos
  para `service_role`; no almacena datos de tarjeta.
- Los intentos pendientes, rechazados o cancelados no cierran de forma
  irreversible una intención; una aprobación posterior compatible puede
  aplicarse una sola vez.
- `refunded` total atribuible revoca solo su concesión; `partially_refunded`,
  `charged_back`, `in_mediation` y estados ambiguos quedan en
  `revision_manual`.
- La comprobación de la ruta Mini App con HMAC extremo a extremo continúa
  pendiente porque el webview no fue observable desde Telegram Web
  automatizado; el receptor conserva compatibilidad temporal con la
  autenticación interna anterior. Esta limitación no invalida el smoke de
  Telegram ni autoriza a retirar la compatibilidad sin una prueba adicional.
