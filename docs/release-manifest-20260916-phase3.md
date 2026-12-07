# Manifiesto de release — Fase 3 trial y onboarding

- **Fecha de captura:** 2026-09-16, `America/Lima`
- **Repositorio:** `CCuetoC/dentobot`
- **Rama integrada:** `main`
- **Commit de código:** `43569269f0fa756b83e6fc0ed0b6091b0f7536e3`
- **Worktree al integrar:** limpio después del commit de código
- **Registro documental:** este manifiesto acompaña el commit documental de la fase

## Alcance

Este release integra en el bot la autorización y reclamación atómica del trial,
y el onboarding transaccional por tenant. No modifica pagos, precios, catálogo,
IA, PDF ni el contrato HTTP de Telegram.

## Migraciones

- Migración lógica: `20260915192509_atomic_trial_onboarding`.
- Estado remoto: **ya aplicada**, confirmado mediante la lista de migraciones de
  Supabase.
- Estado local: el SQL equivalente está versionado en
  `supabase/migrations/20260915192509_atomic_trial_onboarding.sql`.
- Acción remota en este release: **ninguna**. No se reescribió
  `schema_migrations`, no se creó una migración vacía y no se aplicó DDL
  duplicado.

## Validación

- Suite Deno: **122 passed, 0 failed**.
- `deno check` de `telegram-bot`: **PASS**.
- `node --check public/app.js`: **PASS**.
- `git diff --check`: **PASS**.
- Reconstrucción local: las migraciones se aplicaron en orden hasta
  `20260915192509`.
- `supabase db reset`: no concluyó por un `EOF` del motor Docker Desktop al
  eliminar un contenedor auxiliar; no hubo error SQL reportado.
- CI de GitHub para este commit: el manifiesto se redactó antes de incorporar el
  resultado; las validaciones posteriores y el estado vigente están recogidos
  en el manifiesto de activación acumulado de `telegram-bot` v199.
- Smoke Telegram: **PENDIENTE** en la fecha de captura. Posteriormente, tras la
  activación aprobada de `telegram-bot` v199, el propietario confirmó `PASS`
  para audio y para texto con tres procedimientos y múltiples opciones.

## Runtime remoto

La migración ya existe en Supabase. `telegram-bot` estaba en la versión 198 en
la captura de este manifiesto,
porque el paquete de producción incluye logo y fuentes embebidos y el control de
revisión automática supera su límite. No se desplegó un paquete parcial ni se
usó un bypass. Posteriormente se activó la publicación aprobada en v199 y el
runtime quedó validado con smoke `PASS`.

## Rollback

Si el smoke falla después de una activación futura, se detendrán nuevas
emisiones, se preservarán cotizaciones e intentos y se promoverá la última
versión validada del bot. La migración es forward-only; no se borrarán datos ni
se editará el historial remoto.
