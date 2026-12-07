# Manifiesto de release — Fase 4 entrega de PDF reconciliable

- **Fecha de captura:** 2026-09-16, `America/Lima`
- **Repositorio:** `CCuetoC/dentobot`
- **Rama integrada:** `main`
- **Commit de integración en `main`:** `eb84ce46d623dc5ee30768b1b7f095f09d71263f`
- **Registro documental:** este manifiesto acompaña el cierre documental de
  la fase

## Alcance

La fase endurece la entrega del PDF por Telegram sin cambiar pagos, precios,
IA, catálogo, datos históricos ni contratos públicos. La máquina de estados
existente distingue fallos conocidos antes del envío de entregas ambiguas y
evita reenvíos automáticos que podrían duplicar el documento o el contador.

También elimina el parseo Markdown de mensajes dinámicos de cotización,
catálogo, perfil y reporte. Los caracteres variables se conservan como texto
plano.

## Persistencia y migraciones

- No se creó una migración nueva.
- El checkout local conserva la definición en
  `20260913235126_pdf_delivery_state.sql`; Supabase registra su equivalente
  lógico ya aplicado como `20260913235817` (`pdf_delivery_state`).
- No se modificó `schema_migrations`, no se creó una migración vacía y no se
  aplicó DDL remoto en este release.
- El runbook operativo está en
  [`docs/runbooks/pdf-delivery-reconciliation.md`](runbooks/pdf-delivery-reconciliation.md).

## Validación local

- Suite Deno: **126 passed, 0 failed**.
- Pruebas específicas de mensajes y estados: **4 passed, 0 failed**.
- `deno check` de `telegram-bot`: **PASS**.
- `node --check public/app.js`: **PASS**.
- `git diff --check`: **PASS**.
- La cobertura nueva verifica caracteres `_`, `*`, corchetes, paréntesis,
  rechazos HTTP definitivos, timeouts y presencia de `message_id`.

## Runtime remoto y smoke

Las versiones remotas verificadas antes de activar este código son:

| Edge Function | Versión remota | Estado |
|---|---:|---|
| `telegram-bot` | 198 | ACTIVE |
| `mini-app-api` | 100 | ACTIVE |
| `mercadopago-webhook` | 68 | ACTIVE |
| `admin-metrics` | 6 | ACTIVE |

`telegram-bot` no se redeployó en la captura de este manifiesto porque su
paquete con logo y fuentes embebidos superaba el límite de revisión automática.
No se usó un bypass ni se subió una versión incompleta. Por eso el smoke de
Telegram estaba **PENDIENTE** en esa fecha. Posteriormente el runtime se activó
de forma aprobada en v199 y el propietario confirmó `PASS` para audio y para
texto con tres procedimientos y múltiples opciones.

## Rollback

Si se requiere volver atrás, se promueve el último despliegue validado o se
revierte únicamente el commit de código de esta fase. No se borran
cotizaciones, intentos, `message_id`, mensajes, pagos ni estados inciertos.
Una corrección de esquema futura será forward-only.
