# Release manifest — fases 5 y 6

Fecha de captura: **15/09/2026**, `America/Lima`  
Estado en la captura: **piloto controlado; smoke de Telegram pendiente de
confirmación manual**. Estado posterior: smoke cerrado como `PASS` tras activar
`telegram-bot` v199.

## Código y control de cambios

| Campo | Valor |
|---|---|
| Repositorio | `CCuetoC/dentobot` |
| Rama integrada | `main` |
| SHA funcional | `fe57fffef124b42342319646cc9c7df97eb0088d` |
| Commits de Fase 5 | `2f2f491`, `fe57fff` |
| Commit de Fase 6 | `92e6a5b` |
| Migraciones aplicadas en este release | Ninguna |

## Supabase Edge Functions

| Función | Estado | Versión | SHA de artefacto |
|---|---|---:|---|
| `telegram-bot` | ACTIVE | 198 | `7e29506964b3acee5f2a95f6f93b573cfed35d529bb5e42c66f4b304f8f473c1` |
| `mini-app-api` | ACTIVE | 100 | `78c82c5d08495a6609ae5f962ad789312f62539c6ca9deb083e4a0ccbe04722e` |
| `mercadopago-webhook` | ACTIVE | 68 | `58e93e5fa7f57c2644b433f1da57eaf0e24901af3988ca937d5c64567affb8af` |
| `admin-metrics` | ACTIVE | 6 | `188ad0d3353cb134574610799f884ed21de7b1ad45f706027aa0820698912df0` |

`telegram-bot` no se desplegó en esta fase. El guard de audio está en el
repositorio, pero la revisión automática no admite el paquete de producción de
aproximadamente 2.93 MiB por sus assets embebidos. No se publicó un paquete
incompleto.

## Vercel

| Campo | Valor |
|---|---|
| Proyecto | `dentobotpanel` |
| Entorno | Production |
| Deployment | `dpl_<redacted>` |
| Estado | READY |
| URL | `https://panel.example.com/admin` |

## Validaciones

- Suite Deno: **119 passed, 0 failed**.
- `deno check`: `mini-app-api`, `admin-metrics`, `telegram-bot` y
  `scripts/deploy_supabase.ts`: `PASS`.
- Frontend: `node --check public/app.js` y `node --check admin/public/app.js`:
  `PASS`.
- `git diff --check`: `PASS`.
- GitHub Actions `DentoBot checks`: run `35053123928`, `success`.
- Verificación HTTP del dashboard: `/admin` respondió `200` y `/app.js`
  contiene el estado de sincronización, manejo de timeout y `no-store`.
- Smoke Telegram: **pendiente** de ejecución/confirmación manual en la fecha de
  captura; no se registraba como aprobado en ese momento. Posteriormente, el
  propietario confirmó `PASS` para audio y para texto con tres procedimientos y
  múltiples opciones tras la activación de v199.

## Alcance y rollback

El release modifica paginación de reportes, límites de operaciones de catálogo,
límite de bytes de audio, sincronización/estado de costos y robustez del
dashboard. No modifica Fase 4, migraciones, pagos, catálogo ni datos históricos.

Rollback de código: promover el último despliegue validado de cada función o
revertir los commits `fe57fff` y `92e6a5b` según el componente afectado. No se
requiere rollback de base de datos para este release.
