# Manifiesto de release — cierre de autenticación interna legacy

- **Fecha de captura:** 2026-09-16, `America/Lima`
- **Repositorio:** `CCuetoC/dentobot`
- **Rama de desarrollo:** `codex/phase1-close-legacy-auth`
- **Rama integrada:** `main`
- **Base:** `origin/main` en `6300986af49e6c948732ef7747dc38221813dde5`
- **Commit funcional:** `21894ec`
- **Commit de integración:** `525996a84b0af5c301ab7cfef6fa58f4fdd1e94b`
- **Estado en la captura:** integrado en `origin/main`; despliegue y smoke
  pendientes en ese momento. **Estado posterior:** desplegado en v199 y smoke
  cerrado como `PASS`.

## Alcance

Se retiró la compatibilidad con el header `x-dentobot-internal-key` y con el
formato de solicitud que no incluía `tenant_id`. La entrega de PDF desde la
Mini App solo puede usar la solicitud canónica firmada con
`DENTOBOT_INTERNAL_HMAC_SECRET`.

El `SUPABASE_SERVICE_ROLE_KEY` no se eliminó del backend: continúa siendo una
credencial server-side para consultar Supabase y nunca se acepta como
autenticación entre Edge Functions.

## Validación local

- Suite Deno: **122 passed, 0 failed**.
- `deno check` de `telegram-bot`: **PASS**.
- `node --check public/app.js`: **PASS**.
- `git diff --check`: **PASS**.
- La forma legacy sin `tenant_id` es rechazada por el validador HMAC.
- No se creó ni modificó ninguna migración.

## Runtime remoto

El commit está integrado en `origin/main`, pero todavía no está desplegado en
Supabase. Las versiones remotas verificadas antes del cambio son:

| Edge Function | Versión | Estado |
|---|---:|---|
| `telegram-bot` | 198 | ACTIVE |
| `mini-app-api` | 100 | ACTIVE |
| `mercadopago-webhook` | 68 | ACTIVE |
| `admin-metrics` | 6 | ACTIVE |

El despliegue de `telegram-bot` requiere un mecanismo aprobado porque el
paquete supera el límite automático de revisión debido a sus assets
embebidos. No se usó bypass ni se publicó una versión parcial.

## Smoke y cierre

En la fecha de esta captura, el smoke de Telegram quedaba pendiente de
ejecutarse después de la activación del runtime. Posteriormente, el propietario
confirmó `PASS` tanto para el flujo de audio hasta el PDF como para el caso de
texto con tres procedimientos y múltiples opciones.

La versión 199 de `telegram-bot` activó este código junto con el resto del
hardening acumulado; esta evidencia posterior se conserva en
[`docs/release-manifest-20260916-phase4-runtime.md`](release-manifest-20260916-phase4-runtime.md).

Rollback de código: revertir únicamente el commit `21894ec` mientras se
resuelve la estrategia de despliegue. No hay rollback de base de datos porque
no hubo cambios de esquema.
