# Manifiesto de activación — Fase 4 y hardening acumulado del bot

- **Fecha de activación:** 2026-09-16 13:32, `America/Lima`
- **Repositorio:** `CCuetoC/dentobot`
- **Rama:** `main`
- **SHA de código:** `eb84ce46d623dc5ee30768b1b7f095f09d71263f`
- **SHA del árbol usado para desplegar:** `1b968bbf303a94c3de6ad033dd8953be3d0b28a7`
- **SHA de `main` antes de registrar este cierre documental:** `34b9e8d527315eabf655eb9aa8079016eac84693`
- **Proyecto Supabase:** `<project-ref>`
- **Estado de cierre:** runtime activo; smoke de Telegram confirmado como `PASS`

## Activación remota

| Edge Function | Versión | Estado | Hash del bundle |
|---|---:|---|---|
| `telegram-bot` | 199 | `ACTIVE` | `97035c615573362ff673f51d85614ac5b57840d1fe35dd37a98d037ff4bde7a2` |
| `mini-app-api` | 100 | `ACTIVE` | `78c82c5d08495a6609ae5f962ad789312f62539c6ca9deb083e4a0ccbe04722e` |
| `mercadopago-webhook` | 68 | `ACTIVE` | `58e93e5fa7f57c2644b433f1da57eaf0e24901af3988ca937d5c64567affb8af` |
| `admin-metrics` | 6 | `ACTIVE` | `188ad0d3353cb134574610799f884ed21de7b1ad45f706027aa0820698912df0` |

La versión 199 activa el cierre de autenticación interna HMAC, la reclamación
atómica del trial/onboarding, el límite de audio y la entrega reconciliable de
PDF. También conserva los mensajes dinámicos como texto plano y no reenvía a
ciegas una entrega incierta.

El despliegue se hizo con la CLI de Supabase usando el paquete completo. La
CLI mostró una advertencia local de Docker no iniciado, pero el bundle y la
subida finalizaron correctamente; no se omitieron fuentes, logo ni
dependencias.

## Validación

- Suite local: **126 pruebas, 0 fallos**.
- `deno check` de `telegram-bot`: **PASS**.
- `node --check public/app.js`: **PASS**.
- `git diff --check`: **PASS**.
- No se modificaron secretos ni migraciones durante la activación.
- En la captura de activación, el smoke de Telegram (audio y caso de texto con
  tres procedimientos y múltiples opciones) estaba **PENDIENTE** de ejecución
  manual.
- **Cierre posterior confirmado por el propietario:** `PASS` para audio →
  transcripción → extracción → cálculo → confirmación → PDF, y `PASS` para el
  caso de texto con tres procedimientos y múltiples opciones.
- Este cierre es evidencia operativa del runtime activo y no modifica el SHA
  del código desplegado ni los hashes de los bundles registrados arriba.

## Rollback

Si el smoke manual falla, no se reenvía el audio ni se hacen cambios
adicionales. Se revisan logs, configuración y versión remota; si procede, se
promueve la última versión estable de `telegram-bot`. No se borran pagos,
eventos, cotizaciones ni estados de entrega.
