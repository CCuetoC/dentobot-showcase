# DentoBot 🦷⚡

> **Nota:** Versión showcase sanitizada (código y ADRs reales; credenciales, URLs productivas y datos de piloto reemplazados por placeholders).

> Asistente administrativo inteligente en Telegram para la cotización instantánea y cálculo determinista de tratamientos dentales en el mercado peruano.

![Logo](DentoBotLogoOriginal.png)

---

## 📋 Tabla de Contenidos
1. [Descripción General](#-descripción-general)
2. [Estado verificado](#-estado-verificado)
3. [Arquitectura y Stack Tecnológico](#-arquitectura-y-stack-tecnológico)
4. [Flujo de Trabajo del Asistente](#-flujo-de-trabajo-del-asistente)
5. [Estructura del Proyecto](#-estructura-del-proyecto)
6. [Guía de Instalación Local](#-guía-de-instalación-local)
7. [Configuración de Variables de Entorno](#-configuración-de-variables-de-entorno)
8. [Base de Datos (Supabase)](#-base-de-datos-supabase)
9. [Despliegue en Supabase Edge Functions](#-despliegue-en-supabase-edge-functions)
10. [Design System y tarifario](#-design-system-y-tarifario)
11. [Licencia](#-licencia)

---

## 🚀 Descripción General
**DentoBot** permite a los odontólogos generar cotizaciones clínicas de alta precisión en segundos a partir de notas de voz o textos informales enviados por Telegram. Cada dentista opera con un catálogo independiente basado en el tarifario oficial.

El sistema usa `gpt-transcribe` para audio y **GPT-5.6 Luna** para limpiar muletillas y extraer entidades clínicas estructuradas. El motor determinista usa los precios oficiales del catálogo y genera un PDF corporativo con perfil profesional (incluyendo ciudad y distrito) listo para enviar al paciente vía WhatsApp.

### Identidad visual del dashboard web — 17/09/2026

El proyecto web separado del dashboard administrativo incorpora un favicon
basado en el isotipo original de DentoBot: robot-diente turquesa/azul sobre
fondo transparente, sin el wordmark para mantener legibilidad en la pestaña del
navegador. El recurso vive en `admin/public/favicon.png`, mide 64 × 64 px y
pesa aproximadamente 5,8 KB.

Este recurso es únicamente una señal visual del sitio web
[`panel.example.com/admin`](https://panel.example.com/admin). No
interviene en la Mini App de Telegram, la autenticación, las métricas, los
pagos ni la generación de PDF. La documentación específica del dashboard está
en [`admin/README.md`](admin/README.md). La actualización se publicó en
producción el 17/09/2026 mediante el deployment de Vercel
`dpl_<redacted>`, reportado en estado `READY`.

## ✅ Estado verificado

### Release actual — Fase 4: entrega de PDF reconciliable — 16/09/2026

El código de esta fase está integrado en `origin/main` mediante el commit
`eb84ce46d623dc5ee30768b1b7f095f09d71263f`. La entrega de PDF conserva la
máquina de estados por intento `pendiente → emitiendo → entregado →
confirmado`, con `entrega_incierta` cuando Telegram pudo aceptar el archivo
pero no puede confirmarse la escritura posterior.

Los fallos conocidos antes de enviar liberan el intento para un retry manual.
Los timeouts, errores de red, respuestas 5xx y respuestas con
`message_id` sin registro completo conservan la incertidumbre y no provocan
reenvío automático. La confirmación posterior sigue siendo idempotente por
tenant, cotización e intento.

Los captions, resúmenes, catálogo, perfil y reportes que contienen datos del
usuario o del catálogo se envían como texto plano; así caracteres como `_`,
`*`, corchetes y paréntesis no son interpretados por Markdown. El runbook de
reconciliación manual está en
[`docs/runbooks/pdf-delivery-reconciliation.md`](docs/runbooks/pdf-delivery-reconciliation.md).

No se agregó una migración. El checkout local conserva la definición en
`20260913235126_pdf_delivery_state.sql` y Supabase registra su equivalente
lógico aplicado como `20260913235817` (`pdf_delivery_state`). Tampoco se
agregó una cola, endpoint público ni reenvío ciego.

La validación local terminó con **126 pruebas y 0 fallos**, `deno check`,
`node --check` y `git diff --check` correctos. El código quedó desplegado en
`telegram-bot` versión 199 (`ACTIVE`) con el paquete completo, incluido el
logo y las fuentes embebidas. El propietario confirmó el smoke de Telegram
como **PASS**: audio → transcripción → extracción → cálculo → confirmación →
PDF, y texto con tres procedimientos y múltiples opciones.

El manifiesto de activación registra el SHA del código y del árbol usados para
desplegar, la versión remota, el hash del bundle y el smoke confirmado en
[`docs/release-manifest-20260916-phase4-runtime.md`](docs/release-manifest-20260916-phase4-runtime.md).

### Release histórico — Fase 3: trial y onboarding atómicos — 16/09/2026

El código de esta fase está integrado en `origin/main` mediante el commit
`43569269f0fa756b83e6fc0ed0b6091b0f7536e3`. El onboarding ahora se ejecuta en
una RPC transaccional que crea o recupera el tenant, prepara su catálogo y
garantiza un trial utilizable. La reclamación de una emisión usa una segunda
RPC transaccional que bloquea la cotización y la suscripción, cuenta las
emisiones reservadas y devuelve estados explícitos antes de generar el PDF.

La migración lógica
`20260915192509_atomic_trial_onboarding` ya figura aplicada en el proyecto
Supabase; el archivo equivalente queda versionado localmente para reproducir el
contrato sin reescribir el historial remoto. No se ejecutó una migración nueva
ni se modificaron datos de producción en este release.

La validación local terminó con **122 pruebas y 0 fallos**, `deno check`,
`node --check` y `git diff --check` correctos. La reconstrucción local aplicó
las migraciones hasta Fase 3; el `db reset` posterior quedó limitado por un
`EOF` de Docker Desktop al eliminar un contenedor, no por un error SQL. En la
captura de esta fase el smoke estaba pendiente; posteriormente, tras activar
el runtime v199, el propietario confirmó como **PASS** los casos de audio y
texto.

La función `telegram-bot` figuraba en la versión remota 198 en la captura de
esta fase porque su paquete de producción contiene assets embebidos y el
control automático de revisión excedía su límite. No se usó un bypass ni se
desplegó un paquete incompleto; posteriormente el runtime quedó activo en v199
mediante un despliegue aprobado.

El cierre de la compatibilidad de autenticación interna quedó integrado en
`origin/main` mediante el merge `525996a84b0af5c301ab7cfef6fa58f4fdd1e94b`.
El receptor ya no acepta el header legacy basado en
`SUPABASE_SERVICE_ROLE_KEY`; solo admite la solicitud canónica firmada con
HMAC. En la captura inicial el despliegue y el smoke posterior seguían
pendientes; ambos quedaron cerrados posteriormente con `telegram-bot` v199 y
smoke **PASS**.

### Release histórico de las fases 5 y 6 — 15/09/2026

El release de `origin/main` registrado en esa fecha fue
`fe57fffef124b42342319646cc9c7df97eb0088d`.
La Fase 5 añadió paginación estable de reportes, `has_more`, rate limit para
edición de precios y un guard de audio de 8 MiB/60 segundos. La Fase 6 añadió
timeouts y autorización exacta en `admin-metrics`, además del estado de edad de
la sincronización real de costos OpenAI. Los tokens por tenant se conservan
como telemetría; no se convierten en costos calculados.

En Supabase estaban activos `mini-app-api` v100 y `admin-metrics` v6. El bot v198
y el webhook de Mercado Pago v68 no recibieron cambios en esa captura. El guard
de audio estaba versionado, pero su activación en `telegram-bot` quedaba
pendiente porque el paquete de producción incluye fuentes y logo embebidos y
excede el límite de revisión automática de despliegue; posteriormente quedó
activo en v199. No se mutiló el paquete ni se mezcló con la Fase 4.

El dashboard actualizado está publicado en
[`panel.example.com/admin`](https://panel.example.com/admin).
GitHub Actions validó el release con el run `35053123928` en `success` y la
suite local terminó con **119 pruebas y 0 fallos**. En la captura de este
release el smoke estaba pendiente; el propietario lo confirmó posteriormente
como **PASS** en audio y texto tras la activación del runtime v199. No se
aplicaron migraciones en este release.

### Revalidación operativa histórica — 15/09/2026

La línea base de entrada de la Fase 0 fue `6ad8fde766290b402dacb0a79f4fde3a109b68e`;
el release vigente de la Fase 2 es `16a023fb7a7ed737804a96a9dda2a61cd5a7dd53`,
confirmado después del push.
La captura completa de SHA, worktree, funciones, migraciones, RLS, advisors,
CI y límites de evidencia está en
[`docs/release-manifest-20260915.md`](docs/release-manifest-20260915.md).
Las Edge Functions activas verificadas son: `telegram-bot` versión 198,
`mini-app-api` versión 99, `mercadopago-webhook` versión 68 y `admin-metrics`
versión 5. La suite local terminó con **111 pruebas y 0 fallos**.

La Fase 4 añadió un lease de procesamiento de 15 minutos para recuperar
actualizaciones de Telegram que queden atascadas en `processing`; una ejecución
vigente sigue tratándose como duplicada y el máximo continúa siendo tres
intentos. El smoke posterior terminó en `PASS` con audio, cálculo, confirmación
y PDF. La Fase 1 añadió autenticación HMAC entre funciones y separación
explícita de entornos de Mercado Pago; la compatibilidad temporal del receptor
antiguo se conserva hasta probar el webview de la Mini App de extremo a extremo.
La Fase 2 añadió intentos de pago idempotentes, renovación segura después de
`vencida`/`cancelada` y revisión manual para reembolsos parciales o ambiguos.

La Mini App también aplica el acceso comercial en servidor para bloquear nuevas
mutaciones de catálogo y emisión de PDF cuando el trial está agotado o no hay
un pase activo. El backend sigue siendo la autoridad; la interfaz solo refleja
el estado recibido.

La política técnica actual conserva pagos, eventos de idempotencia, auditoría y
datos clínico-operativos sin purga automática. La exportación administrativa por
tenant ya tiene un procedimiento controlado y el restore drill local quedó
validado; no se borran datos de producción como parte de la operación normal.
Consulta [`docs/data-lifecycle.md`](docs/data-lifecycle.md), el runbook de
continuidad [`docs/operational-continuity.md`](docs/operational-continuity.md),
el informe de índices [`docs/index-review-20260914.md`](docs/index-review-20260914.md) y el
[ADR-0014](docs/adr/0014-retencion-sin-purga-automatica.md).

El endurecimiento operativo quedó comprobado en GitHub Actions: `DentoBot
checks` terminó en `success` para `789496a` y el workflow de migraciones desde
cero terminó en `success` (run `34940230013`). La migración remota de límites
operativos coincide con el repositorio hasta `20260915070129`.
El smoke manual posterior al despliegue de `mini-app-api` versión 95 fue
confirmado como `PASS` el 15/09/2026.

Los commits y versiones anteriores que aparecen en los párrafos históricos de
este README se conservan como trazabilidad y no sustituyen la línea base del
manifiesto vigente. DentoBot se mantiene en producción piloto:

- pagos únicos prepago con Checkout Pro y Preference API;
- cuatro precios server-side: S/99, S/274, S/524 y S/999;
- webhook firmado e idempotente, sin `/preapproval` ni cobros recurrentes;
- catálogo operativo de 245 servicios activos;
- diseño PDF Editorial Premium · Aire con fuentes Inter subsetted;
- checkout idempotente por tenant y ledger de concesiones prepago para reembolsos;
- base de aliases explícitos por tenant, con RLS y acceso exclusivo de servidor;
- entrega de PDF con estados persistentes por intento, mensaje de Telegram e
  idempotencia de confirmación;
- RPC administrativa de KPIs comerciales agregados, protegida para
  `service_role`;
- `mini-app-api` desplegado como versión 100;
- `mercadopago-webhook` desplegado como versión 68;
- `telegram-bot` desplegado como versión 198 en esa captura histórica;
- `admin-metrics` desplegado como versión 6;
- dashboard administrativo `panel.example.com/admin` desplegado en
  Vercel con Google OAuth y métricas verificadas;
- smoke Telegram → audio → extracción → cálculo → PDF con resultado `PASS` en
  el release anterior; el smoke de Fase 3 estaba pendiente en esa captura y
  quedó cerrado posteriormente con el runtime v199;
- smoke adicional por texto con tres procedimientos y variantes clínicas con
  resultado `PASS` en el release anterior.

La RPC de métricas comerciales ya está implementada y validada contra el
esquema real. El dashboard administrativo web separado está publicado en
`https://panel.example.com/admin` como aplicación independiente de
Vercel. Su Edge Function `admin-metrics` valida el JWT, el correo exacto y el
rol administrativo antes de consultar las RPC. Google OAuth, CORS y la
asociación del tenant administrativo fueron validados el 14/09/2026; el panel
mostró métricas actualizadas sin exponer `service_role`.

### Histórico — Fase funcional completada: aislamiento de cotizaciones (13/09/2026)

> Este bloque conserva la evidencia de esa fase y su SHA histórico. El estado
> vigente de la rama y del runtime está en el manifiesto del 15/09/2026.

El commit `0a2146dcfaebc17c51b0b25b4625cfa0c8e0143d` se incorporó a
`origin/main` y fue validado con `deno check` y las 79 pruebas existentes.
Esta fase aplica el `dentista_id` a las lecturas, ediciones, cancelaciones,
confirmaciones, búsquedas por `telegram_message_id` y emisión de PDF desde la
Mini App.

- [x] Push a `origin/main`; el estado documental quedó registrado en
  `e5ef67ac13f4b9150613bed8ca1ee77774bfaf36`.
- [x] Despliegue independiente de `telegram-bot` en Supabase.
- [x] Smoke de audio hasta la entrega del PDF: `PASS`.
- [x] Smoke adicional de texto con tres procedimientos y múltiples opciones:
  extracción, cálculo y PDF: `PASS`.

La fase queda cerrada. No modifica contratos públicos, pagos, catálogo ni
frontend. La reconciliación del historial de migraciones quedó cerrada de forma
forward-only y está documentada en
[`docs/migration-history-reconciliation.md`](docs/migration-history-reconciliation.md).
Las entradas históricas de Dentalink no se consideran pendientes funcionales.

El fundamento de estas decisiones, la separación entre estado vigente, legado,
evidencia y propuestas, y las reglas para interpretar auditorías se mantiene en
[`docs/adr/README.md`](docs/adr/README.md), que es la fuente canónica de ADR.
Los ADR no reemplazan la verificación del código, las migraciones ni el entorno
desplegado.

Durante el hardening posterior se aplicó en Supabase una migración de permisos
para tablas internas y RPC, seguida de una limpieza de políticas duplicadas.
Estas migraciones están incluidas en `origin/main` desde el commit `597615b`;
no cambian el código de las Edge Functions ni el flujo comercial.

La Mini App se abre desde Telegram sin login adicional. El backend valida la identidad de Telegram (`initData` o token HMAC de panel) y autoriza el acceso únicamente al tenant del dentista. Supabase Auth queda reservado para una futura modalidad con equipos multiusuario o acceso web externo.

### Suscripciones y pagos

La monetización está definida como un trial de **30 cotizaciones emitidas**, con acceso completo y sin plan gratuito permanente. Al emitir la cotización número 30, se bloquean nuevas cotizaciones hasta activar un pase prepago.

La pasarela activa es **Mercado Pago Perú**, mediante Checkout Pro y la Preference API
(`POST /checkout/preferences`). El modelo vigente son pases de acceso prepago con
renovación manual; el flujo recurrente `/preapproval` no es utilizado por la aplicación.

| Pase | Duración | Precio |
|---|---:|---:|
| Mensual (`pass_1m`) | 30 días | S/99 |
| Trimestral (`pass_3m`) | 90 días | S/274 |
| Semestral (`pass_6m`) | 180 días | S/524 |
| Anual (`pass_1y`) | 365 días | S/999 |

### Integraciones de Mercado Pago — limpieza documentada — 19/09/2026

El proyecto DentoBot conserva únicamente la integración productiva **DentoBot
Checkout Pro** (`3865976678947075`). Las aplicaciones legacy **DentoBot
Suscripciones** y **DentoBot Checkout Transparente** fueron eliminadas por el
propietario desde Mercado Pago. **AutoBitacora** pertenece a otro proyecto y
no fue modificada.

Esta depuración no cambia credenciales, precios, webhooks, pagos históricos ni
el código de compatibilidad legacy. Las credenciales activas de Checkout Pro
continúan administrándose exclusivamente mediante Supabase Secrets.

La Mini App solo envía el `plan_id`. El backend resuelve el tenant, monto, días y
moneda PEN, crea una intención interna y abre el `init_point` de Mercado Pago. El
webhook consulta el pago real, valida firma, monto y moneda, y aplica el acceso de
forma atómica e idempotente. Un pago pendiente, rechazado, cancelado o reembolsado
no activa acceso. Los datos históricos de suscripciones se conservan como registro
del estado comercial, no como débitos automáticos.

Las rutas antiguas de suscripciones recurrentes se mantienen solo para
compatibilidad controlada y no forman parte del flujo activo. La Mini App usa
Preference API; no envía datos de tarjeta ni acepta monto, duración o tenant desde
el navegador.

Para la prueba productiva controlada se utilizó temporalmente una excepción
server-side y tenant-scoped mediante `MERCADOPAGO_PRODUCTION_TEST_ENABLED`,
`MERCADOPAGO_PRODUCTION_TEST_TENANT_ID`,
`MERCADOPAGO_PRODUCTION_TEST_PRICE_PEN` y
`MERCADOPAGO_PRODUCTION_TEST_EXPIRES_AT`. La excepción ya fue retirada y esas
variables ya no forman parte de la configuración activa. Nunca se aceptó el
monto desde el navegador ni se registraron secretos en Git, frontend o logs.

### Estado de verificación de Mercado Pago — 11/09/2026

El webhook `mercadopago-webhook` quedó desplegado en Supabase como versión 55.
El commit `55ac055` corrigió la diferencia entre el entorno de firma y el
entorno de consulta del simulador: cuando Mercado Pago envía
`live_mode:false`, se valida la firma con el secreto de prueba aunque la URL
seleccionada sea la productiva; la consulta del pago conserva el entorno de la
URL. No se copiaron secretos al repositorio, frontend ni logs.

El resultado aprobado de la prueba controlada de Mercado Pago fue un
`pass_1m` temporal de S/5 en PEN para el tenant de Luis: una intención aprobada
y un único pago del proveedor, sin duplicación. La excepción temporal ya fue
retirada, Luis volvió a `exenta` y su fecha de vencimiento quedó sin límite. El
pago y sus registros históricos se conservaron. Los precios oficiales continúan
siendo S/99, S/274, S/524 y S/999.

La verificación técnica quedó cerrada con 79 pruebas exitosas, `deno check`,
`git diff --check` y smoke test de Telegram `PASS`: audio recibido,
transcripción, extracción, cálculo determinista, confirmación y entrega del
PDF. El PDF generado en esta comprobación fue
`Presupuesto_Paciente_de_prueba_audio_uno.pdf`.

También quedaron cerrados los tres controles históricos de pagos: el RPC
`aplicar_pago_prepago` devolvió `duplicado` al reprocesar el pago aprobado y los
contadores permanecieron en una sola intención aprobada y un solo pago del
proveedor; el webhook desplegado respondió `401 INVALID_SIGNATURE` ante una
firma inválida; y la suite confirmó que `pending`, `rejected`, `cancelled` y
`refunded` no se consideran estados aprobados ni conceden acceso. Se corrigió
además la ruta de retorno duplicado para calificar `suscripciones.fecha_fin` y
evitar el error de columna ambigua.

### Fase 3 — Checkout idempotente y ledger de reembolsos — 13/09/2026

La Fase 3 quedó implementada en dos capas separadas para no mezclar el checkout
con la aplicación del acceso:

- [x] El commit `7d218eb` agregó `x-idempotency-key` por operación de checkout.
  La clave se registra por tenant y una repetición devuelve la misma intención
  en lugar de crear otra preferencia. Una compra nueva debe usar una clave nueva.
- [x] El commit `57e3f90` agregó el ledger
  `mercadopago_prepago_concesiones`. Cada pago aprobado nuevo registra su
  `plan_id`, días, monto, intervalo de acceso y pago externo de forma única.
- [x] Un reembolso recibido como `refunded` pasa por la RPC interna
  `revocar_pago_prepago`, revoca únicamente la concesión conocida y recalcula
  el vencimiento a partir de las concesiones activas restantes. Las compras
  posteriores no se reducen.
- [x] Los pagos históricos que no tienen una concesión en el ledger quedan en
  `revision_manual`; el sistema no infiere fechas ni revoca acceso a ciegas.
  Las cuentas `exenta` se registran como `no_aplicable` y no cambian su acceso.
- [x] Las RPC del ledger usan `SECURITY DEFINER`, `search_path` fijo, RLS,
  política explícita de denegación para `anon`/`authenticated` y `EXECUTE`
  exclusivo para `service_role`. No se creó un endpoint público nuevo.
- [x] Migraciones remotas aplicadas y versionadas localmente:
  `20260913210100_prepaid_grant_ledger.sql`,
  `20260913210524_prepaid_grant_ledger_hardening.sql` y
  `20260913210845_prepaid_grant_single_intent_guard.sql`.
- [x] `mercadopago-webhook` quedó desplegado como versión 60 con SHA
  `083563bbd3ea7d876f25913dcae39a7847103dc77f58eec03bc16774bfe1f10e` y
  `verify_jwt=false`. `mini-app-api` y `telegram-bot` no fueron redeployados.
- [x] Validación: `deno check`, `git diff --check` y la suite completa de
  **82 pruebas** pasaron. El asesor de seguridad de Supabase quedó sin lints;
  los avisos restantes son informativos sobre índices todavía no usados.
- [x] Smoke posterior al despliegue: audio enviado una sola vez (3 controles
  visibles antes y 4 después), transcripción, resumen, confirmación y entrega
  de `Presupuesto_Paciente_de_prueba.pdf`: `PASS`.

La ruta de reembolso quedó validada con una prueba productiva controlada el
13/09/2026: se reembolsó totalmente un pago de S/5.00 PEN con tarjeta (pago
identificado internamente por los últimos cuatro dígitos `6198`) y Mercado Pago
devolvió el estado `approved` para el reembolso. El webhook recibió el evento y
actualizó tanto `pagos` como `mercadopago_payment_intents` a `reembolsado`.

El pago era anterior a la creación del ledger y el tenant de prueba permanecía
`exenta`, por lo que no existía una concesión prepaga que revocar y el acceso no
cambió. Este resultado valida la rama segura de revisión manual para pagos
históricos sin concesión; no se infieren fechas ni se revoca acceso a ciegas.
El identificador del pago, del reembolso y del evento se conservan en la base
de datos para trazabilidad, sin registrar secretos ni datos de tarjeta en la
documentación.

Ante un rollback, se detienen nuevos cobros y se promueve el último despliegue
validado. No se borran pagos, intenciones, eventos ni concesiones; cualquier
corrección de esquema se hace mediante una migración posterior.

### Interfaz actual de Telegram

`/start` registra o recupera el tenant y envía un único mensaje de bienvenida con un `ReplyKeyboardMarkup` contraído (`resize_keyboard`, sin `is_persistent`). El teclado contiene exactamente dos `KeyboardButton`:

- `🔄 Reiniciar DentoBot`: genera una nueva bienvenida y un nuevo `panel_token`
  vigente por 24 horas; reutiliza el flujo de `/start`.
- `🦷 Abrir mi panel`: abre la Mini App mediante un botón `web_app`.

Las bienvenidas antiguas pueden conservar temporalmente el texto compatible
`🦷 Iniciar DentoBot`, pero las nuevas bienvenidas usan `🔄 Reiniciar DentoBot`.
No se usa un mensaje técnico invisible ni un segundo mensaje de “Accesos rápidos”. Tampoco se usa `InlineKeyboard` para abrir el panel en el flujo actual. El ícono de cuadraditos junto al clip es la interfaz visual de Telegram para mostrar u ocultar el `ReplyKeyboardMarkup`; no debe confundirse con `BotMenuButton` ni con `InlineKeyboardMarkup`. La configuración se aplica por chat al ejecutar `/start`; el aislamiento de datos continúa siendo por `dentista_id`.

Si el panel responde `401`, muestra una tarjeta visible de sesión vencida,
bloquea búsqueda, filtros, tabla y creación de procedimientos, y solicita
pulsar `🔄 Reiniciar DentoBot` antes de abrir nuevamente el panel. Los errores
de red o `5xx` permiten un solo reintento y luego muestran la acción manual
`Reintentar`; no se rotan tokens ni se cierra o reabre el panel
automáticamente.

### UX/UI de la Mini App

La Mini App adapta automáticamente el tema de Telegram, safe areas y controles
de al menos 44 px. En pantallas pequeñas usa navegación inferior; en la vista
de Pases muestra la selección de pago con un único botón HTML de ancho completo,
sin depender de `Telegram.MainButton`. Reportes, catálogo y
cotizaciones muestran formatos localizados, estados vacíos, reintentos claros y
placeholders de carga que respetan `prefers-reduced-motion`.

Al cambiar de sección, cada vista comienza desde el inicio del contenido. La
vista de Reportes no considera válida una respuesta fallida y permite
reintentar; el rango de fechas elegido se conserva. Estos comportamientos son
de presentación y navegación, y no cambian los contratos de la API.

Estos cambios son visuales y de interacción: no alteran contratos backend,
precios, IA, PDF, aislamiento multitenant ni los botones del bot. Para volver
atrás, se puede promover el despliegue anterior `READY` de Vercel o revertir el
commit específico del bloque y repetir la regresión y el smoke test.

El cierre UX/UI fue confirmado con smoke `PASS` desde Telegram Web: envío del
audio de prueba, transcripción, extracción clínica, cálculo, confirmación y
entrega del PDF. Los audios, auditorías y salidas locales permanecen fuera de
Git.

El smoke del release de recuperación manual también quedó en `PASS`: el panel
mostró 245 servicios oficiales y 1 servicio personalizado preexistente del
tenant, y el flujo de audio llegó hasta la entrega de
`Presupuesto_Prueba_Audio_Uno.pdf` por S/100.00. La prueba no creó ni modificó
ese servicio personalizado.

---

## 🛠 Arquitectura y Stack Tecnológico
- **Interfaz**: [Telegram Bot API](https://core.telegram.org/bots/api) con [grammY](https://grammy.dev/) en TypeScript.
- **Backend**: [Supabase Edge Functions](https://supabase.com/docs/guides/functions) (Deno runtime serverless).
- **Base de Datos**: [Supabase PostgreSQL](https://supabase.com/docs/guides/database) con extensiones relacionales y JSONB.
- **Inteligencia Artificial**: [OpenAI API](https://platform.openai.com/) (`gpt-transcribe` para audio + `GPT-5.6 Luna` para texto).
- **Generación de Documentos**: `pdf-lib` compilado en memoria (sin dependencias de Chromium ni Puppeteer).

### Principios de evolución

El proyecto se desarrolla con cambios pequeños, modulares y reversibles. Las pruebas validan contratos y propiedades del sistema, no respuestas exactas de un caso particular. No se agregan reglas rígidas para resolver un ejemplo aislado; configuración, proveedores de IA, negocio, persistencia, métricas y presentación permanecen separados para conservar flexibilidad y permitir crecer a nuevos modelos, monedas, países y tenants.

Las funciones que reciben varios identificadores relacionados usan objetos tipados con nombres explícitos, evitando errores por el orden de argumentos.

### Catálogo clínico dinámico y matching seguro

Antes de extraer una orden, el backend obtiene únicamente los nombres de los
procedimientos activos del catálogo privado del tenant. Esa lista se inyecta en
el contexto clínico de OpenAI como nombres canónicos; nunca se envían precios,
costos, márgenes, IDs internos, credenciales ni el catálogo de otro dentista.

Cada dentista también puede crear procedimientos personalizados desde su panel
privado indicando nombre, categoría, precio y descripción opcional. Se guardan
activos en su tenant, con código generado por el servidor y rechazo de duplicados
por nombre normalizado; nunca se crean en la plantilla global ni se exponen a otro
dentista. El matching conserva nombres clínicos distintos y no usa sustituciones
silenciosas por palabras clave.

### Baseline visible del catálogo operativo

La Lista de precios del dentista contiene actualmente **245 servicios activos**
y visibles. Este es el catálogo operativo que utiliza el bot; no debe
confundirse con la plantilla global ni con la tabla histórica de auditoría
Dentalink. No hay servicios inactivos en el catálogo privado visible. Cualquier
modificación futura del conjunto de 245 servicios debe ser explícita y
verificarse mediante el contador de la Mini App.
Texto, audio y correcciones usan la misma lista, mientras que el catálogo
completo se conserva separado para el cálculo determinista.

Los nombres se normalizan con Unicode NFD y primero se comparan por nombre o
código exactos. La tabla `catalogo_servicios_aliases` está aislada por
`dentista_id`, con unicidad del alias normalizado por tenant, RLS habilitado y
acceso reservado a `service_role`. El resolver consulta únicamente aliases
explícitos activos; ya no acepta coincidencias implícitas por subconjuntos de
palabras. No se cambia silenciosamente un procedimiento cuando falta un alias
o hay más de una coincidencia: se solicita aclaración. Los procedimientos
personalizados funcionan dentro de su tenant y un catálogo sin procedimientos
activos detiene el flujo antes de consumir IA.

### Fase 5a — Estado de aliases explícitos

El commit `d31df487f1c2b554017d298c2ccf8747f939b8d9` incorporó la base de datos,
el lector server-side y las pruebas de aliases. La tabla conserva RLS,
unicidad por tenant y acceso exclusivo de `service_role`.

### Fase 5b — Inventario y activación estricta de aliases

Se revisaron 186 cotizaciones históricas y se identificaron únicamente dos
abreviaciones no ambiguas: `Profilaxis` → `Profilaxis Dental Completa` y
`Resina Simple` → `Resina Simple (1 Superficie)`. Las formas `Corona`,
`Exodoncia`, `Endodoncia`, `Blanqueamiento` y `Resina Compuesta` se mantienen
como ambiguas y solicitan aclaración.

La migración `20260914035214_aliases_explicitos_catalogo_inicial.sql` registró
10 aliases activos, dos por cada uno de los cinco catálogos privados. La
plantilla global no recibe aliases. El fallback de coincidencia por palabras
fue retirado del resolver; una abreviación nueva debe registrarse explícitamente
en el tenant antes de activar su uso.

La suite específica terminó con 13 pruebas exitosas, el tipado completo de
`telegram-bot` pasó y la verificación remota confirmó que cada alias apunta a
un único código canónico dentro de su tenant. El commit de activación fue
`d19e27280703ad18863af36e4ceaccd4d9a66393`; la suite completa terminó con 90
pruebas exitosas y el smoke posterior al despliegue de `telegram-bot` v193 fue
`PASS`, incluyendo la resolución de `Resina Simple` y la entrega del PDF.

### Robustez operativa implementada

- El webhook registra estados `processing`, `processed`, `failed` y `dead_letter`. La reclamación es atómica y cada `update_id` admite como máximo tres intentos totales: los dos primeros fallos permanecen reintentables y el tercero pasa a `dead_letter`. Los updates ya procesados o enviados a `dead_letter` se responden como duplicados sin repetir efectos ni notificaciones.
- La emisión del PDF se reclama de forma atómica por cotización y tenant. Los dobles clics no generan dos emisiones ni consumen dos veces el trial. El intento persiste `pendiente`, `emitiendo`, `entregado`, `entrega_incierta` o `confirmado`, junto con su identificador de intento y el `telegram_message_id`; después de intentar enviar el documento no se libera automáticamente una emisión incierta.
- El acceso comercial depende de un único RPC de Supabase. Si la consulta autorizante falla, se deniega temporalmente el acceso y se informa un error recuperable.
- Las respuestas clínicas de OpenAI se validan y normalizan antes de calcular precios. El redondeo financiero se centraliza en `redondearDinero()`.
- Las llamadas salientes de las funciones de Mini App y pagos tienen límites
  explícitos para Supabase, Storage, Mercado Pago y llamadas internas; los
  timeouts se registran como errores controlados sin cambiar los contratos de
  pagos.
- Se retiraron los handlers sin consumidores de `api/`; la aplicación usa las Edge Functions de Supabase como backend activo.
- Las columnas comerciales legacy de `dentistas` se conservan por compatibilidad, pero no deben leerse para autorizar acceso. La fuente única es `public.suscripciones.estado` mediante `obtener_acceso_suscripcion()`.

### Histórico — Fase 4 anterior — Entrega de PDF sin duplicación

La entrega del PDF se endureció en el commit `7d20eee3b19805811d9967c0255cd760539d8f17`
mediante una migración forward-only de `cotizaciones_tracker` y RPC protegidas
para `service_role`. Cada emisión tiene un `emision_intento_id`, un estado
técnico persistente y, cuando Telegram confirma la entrega, el
`pdf_telegram_message_id`. La confirmación comercial solo avanza después de
registrar la entrega.

Si falla antes del envío, el intento puede volver a `pendiente`. Si el envío
ocurrió pero no se pudo registrar con certeza, queda en `entrega_incierta` y
no se reemite automáticamente; la reconciliación requiere una operación
manual protegida. Esto evita que un timeout o un fallo posterior de base de
datos produzca un segundo PDF o incremente dos veces el contador.

La fase fue validada con 85 pruebas, `deno check`, `git diff --check`, prueba
transaccional de reclamar → registrar → confirmar sin persistir datos de
prueba, verificación remota de permisos/RLS y asesor de seguridad sin lints.
`telegram-bot` quedó desplegado como versión 191; `mini-app-api` y
`mercadopago-webhook` no fueron redeployados. El smoke manual posterior al
despliegue terminó en `PASS` hasta la entrega del PDF.

### Contrato activo de IA

El flujo de producción está separado por función:

```text
Texto -> gpt-5.6-luna -> DTO clínico -> cálculo determinista
Audio -> gpt-transcribe -> texto -> gpt-5.6-luna -> DTO clínico -> cálculo determinista
```

`whisper-1`, DeepSeek y `gpt-4o-mini` son referencias históricas o alternativas de pruebas; no se seleccionan automáticamente en producción. No existe fallback silencioso entre proveedores.

La integración activa de Luna usa los valores predeterminados de inferencia del modelo. No se envían `temperature` ni `max_completion_tokens` sin validar previamente su compatibilidad con la API. Las métricas de tokens, límites de abuso y logs no deben modificar la solicitud enviada al modelo.

Antes de cambiar un modelo o parámetro, ejecutar una prueba directa de API y pruebas de regresión para texto, audio, extracción JSON, cálculo de precios y generación de cotización. El código histórico no se considera evidencia de comportamiento desplegado hasta verificarlo.

---

## 🔄 Flujo de Trabajo del Asistente

```mermaid
sequenceDiagram
    autonumber
    actor Dentista as Odontólogo (Telegram)
    participant TG as Telegram Bot (grammY)
    participant Edge as Supabase Edge Function
    participant AI as OpenAI (GPT Transcribe + GPT-5.6 Luna)
    participant DB as Supabase PostgreSQL
    participant PDF as PDF Engine (pdf-lib)

    Dentista->>TG: Envía nota de voz (.oga) o texto
    TG->>Edge: Webhook con payload
    Edge->>AI: Transcribe audio y extrae texto -> JSON Clínico
    AI-->>Edge: { paciente, items, descuento, notas }
    Edge->>DB: Consulta costos y aplica Full Cost Model
    DB-->>Edge: Montos calculados y registra 'pendiente'
    Edge-->>Dentista: Resumen interactivo [Confirmar | Editar | Cancelar]
    
    alt Usuario confirma
        Dentista->>TG: Clic en [✅ Confirmar y Crear PDF]
        TG->>Edge: Callback query
        Edge->>PDF: Genera PDF en memoria
        PDF-->>Edge: Buffer PDF
        Edge-->>Dentista: Envío del archivo .pdf formal
    else Usuario edita
        Dentista->>TG: Clic en [✏️ Editar Datos] y responde al mensaje
        TG->>Edge: Reply con corrección de texto
        Edge->>AI: Reprocesa con contexto anterior
        Edge-->>Dentista: Nuevo resumen actualizado
    end
```

---

## 📁 Estructura del Proyecto

```text
dentobot/
├── .env.example                     # Plantilla de variables de entorno
├── .gitignore                       # Exclusiones de Git
├── AGENTS.md                        # Guía de contexto para Agentes de Código AI
├── README.md                        # Documentación principal del repositorio
├── supabase/
│   ├── migrations/                   # Esquema, multitenancy, RLS e idempotencia
│   └── functions/
│       ├── _shared/                  # Contratos comunes de tiempo, dinero y pagos
│       ├── mini-app-api/              # API autenticada de la Mini App
│       ├── mercadopago-webhook/       # Webhook firmado de pagos únicos
│       └── telegram-bot/
│           ├── index.ts             # Entrypoint del Webhook HTTP
│           ├── bot.ts               # Comandos /perfil, /catalogo, /reporte y eventos
│           ├── config.ts            # Validación y parseo de variables de entorno
│           ├── services/
│           │   ├── openai.service.ts    # Extracción estructurada con GPT-5.6 Luna
│           │   ├── clinical-validator.ts # Validación y normalización del DTO clínico
│           │   ├── pricing.service.ts   # Motor determinista Full Cost Model
│           │   ├── pdf.service.ts       # Generación de PDF en memoria
│           │   └── supabase.service.ts  # Capa de datos y persistencia
│           ├── types/
│           │   ├── clinical.types.ts    # DTOs para la IA
│           │   └── database.types.ts    # Tipos generados de Postgres
│           └── assets/
│               ├── logo.ts            # Logo embebido para el PDF
│               └── fonts.ts           # Inter embebida con subsetting
├── tests/                            # Pruebas de contratos clínicos, precios y moneda
```

### Verificación local

```bash
deno check --reload supabase/functions/telegram-bot/index.ts
deno check --reload supabase/functions/telegram-bot/bot.ts
deno test --allow-net --reload tests/clinical_validator.test.ts tests/currency.test.ts tests/pricing_service.test.ts tests/clinical_correction.test.ts
node --check public/app.js
```

La suite actual cubre validación del DTO, corrección clínica, cálculo determinista y redondeo monetario. Las pruebas de reentrega de Telegram y del ciclo completo de pagos permanecen como validación de integración para cambios que toquen esos flujos y para la evolución de la operación productiva piloto.

### Smoke test obligatorio post-despliegue

Después de cada `push` que genere un despliegue, se debe ejecutar una prueba smoke en el chat de prueba de Telegram usando `audio_prueba_cotizacion.ogg`. El resultado esperado es: transcripción correcta, extracción clínica válida, cálculo determinista, resumen, confirmación y PDF entregado. Si falla alguna etapa, se detiene el avance, se revisan despliegue, logs, configuración y regresiones, y se repite la prueba antes de continuar. Los audios de prueba son locales y no se incluyen en commits; los mensajes no se eliminan automáticamente.

El smoke test lo ejecuta directamente el agente con el archivo local disponible; no es necesario que el usuario vuelva a adjuntar el audio ni que ejecute la prueba. Solo se solicita intervención si la sesión de Telegram no está disponible o la plataforma presenta una confirmación puntual de envío.

Para ejecutar la prueba desde Telegram Web: asegurar primero una pestaña autenticada en `https://web.telegram.org/k/#@DrDentoBot` y verificar el chat `Dr. Dento Bot`; si no existe, abrir una pestaña nueva. Antes de enviar, contar los controles `Play audio` visibles. En el chat, abrir `Add an attachment` → `File` (no `Photo or Video`) y elegir `C:\\dev\\personal\\dentobot-mvp\\audio_prueba_cotizacion.ogg`. En el cuadro de diálogo `Send File`, ignorar la tarjeta azul del archivo y pulsar el botón azul de la esquina inferior derecha del propio cuadro de diálogo, identificado por el símbolo blanco de Telegram; no pulsar botones azules de la página que queda detrás. Comprobar que el cuadro desapareció y que el conteo de `Play audio` aumentó exactamente en uno. Recién entonces esperar el resumen, pulsar el último `✅ Confirmar y Crear PDF` y verificar el PDF entregado. La selección como archivo evita tratar el audio como una imagen o video y debe quedar registrada junto con el resultado `PASS` o `FAIL`. Usar timeouts cortos y hasta tres intentos de conexión; no reenviar el audio automáticamente.

### Revisión técnica de seguridad

La revisión del 26/08/2026 es un snapshot histórico; no debe presentarse como
la última verificación del entorno. En el hardening actual se revisaron las
tablas internas, se mantuvo RLS, se revocaron privilegios Data API para
`anon`/`authenticated` y se restringió `aplicar_pago_prepago` a `service_role`.
Después de aplicar la migración y eliminar políticas de denegación duplicadas,
el asesor de seguridad de Supabase devolvió `lints: []`.

La migración `20260913070940_add_foreign_key_indexes_for_audit_and_payments.sql`
resolvió las cuatro claves foráneas sin índice detectadas en la revisión
anterior. El asesor conserva diecisiete avisos informativos de índices sin uso; son
pendientes de análisis de carga y `EXPLAIN`, no se eliminan ni se convierten en
“resueltos” solo para limpiar el reporte. El bucket privado de logos mantiene
sus límites de tamaño y tipo. Las claves secretas se mantienen en funciones
servidoras y no se exponen al frontend. Esta revisión técnica no equivale a una
certificación legal de cumplimiento.

---

## 💻 Guía de Instalación Local

### Prerrequisitos
- [Deno](https://deno.land/) (v1.40+ o superior)
- [Supabase CLI](https://supabase.com/docs/guides/cli) (`npm install -g supabase` o `scoop install supabase`)
- [Node.js](https://nodejs.org/) (v20+ opcional para herramientas de soporte)
- [Git](https://git-scm.com/)

### Paso a Paso

1. **Clonar el repositorio:**
   ```bash
   git clone https://github.com/CCuetoC/dentobot.git
   cd dentobot
   ```

2. **Crear archivo de entorno:**
   ```bash
   cp .env.example .env
   ```

3. **Iniciar Supabase Local (Opcional para desarrollo offline):**
   ```bash
   supabase start
   supabase db reset
   ```

4. **Probar la función localmente:**
   ```bash
   supabase functions serve telegram-bot --env-file .env --no-verify-jwt
   ```

### Comandos disponibles

- `/start`: registra el dentista y prepara su catálogo privado.
- `/catalogo`: muestra los servicios activos del dentista.
- La Mini App permite consultar y editar la lista de precios visualmente.
- `/activar <servicio>` y `/desactivar <servicio>`: gestionan la disponibilidad del servicio en el catálogo privado.
- `/perfil`: consulta o actualiza los datos de la clínica.
- `/reporte`: muestra el resumen mensual y envía el PDF detallado.

El teclado de Telegram se configura únicamente desde el flujo de `/start`. No agregar teclados persistentes, mensajes invisibles, botones de menú azul ni una segunda variante del panel sin actualizar primero este contrato.

El PDF mensual incluye indicadores ejecutivos, total confirmado, potencial pendiente, descuentos, tasa de confirmación, volumen de tratamientos, tratamientos más solicitados y el detalle de cotizaciones con paginación.

Los estados visibles son: **Pendiente de emisión**, **Emitida**, **En edición** y **Descartada**. Son etiquetas de negocio; internamente se conservan los estados técnicos para compatibilidad.

### Límites de protección contra abuso

- Audio: máximo 60 segundos.
- Texto: máximo 3,000 caracteres.
- Cotización: máximo 10 tratamientos.
- IA: máximo 10 solicitudes cada 10 minutos y 50 por día por dentista.

Los límites de IA se validan antes de consumir OpenAI y se registran en
`ai_usage_events` mediante un RPC transaccional ligero. Además, la Mini App
aplica contadores persistentes por tenant para checkout, emisión de PDF y
escrituras de catálogo personalizado mediante
`operational_rate_limit_buckets`; si se supera una ventana devuelve `429` y no
modifica precios, acceso ni pagos.

Cada evento conserva el modelo, `request_id`, tokens y una correlación con la cotización. Así una cotización de audio puede sumar por separado transcripción y extracción. La función administrativa `obtener_metricas_ia` calcula solicitudes, mínimo, máximo, promedio, mediana y p95 sin consumir IA; los registros permiten construir histogramas posteriormente. Estos tokens son telemetría administrativa protegida: se muestran agregados por usuario en el dashboard, pero nunca se convierten en costos.

Para sincronizar estadísticas agregadas de OpenAI se requiere una `OPENAI_ADMIN_KEY` separada:

```bash
deno run --allow-read=.env --allow-env --allow-net scripts/sync_openai_usage.ts
```

Importa por defecto los últimos 30 días, pagina las respuestas de Usage/Costs y
puede recibir un número de días entre 1 y 180 como primer argumento. Usage usa
como máximo 31 buckets diarios por página, según el límite de OpenAI; los
períodos mayores se recorren mediante el cursor de paginación. Por
ejemplo, `scripts/sync_openai_usage.ts 45` importa 45 días. Este proceso es
administrativo y no forma parte del webhook de Telegram. Para mantener el
dashboard actualizado existe el workflow protegido
`.github/workflows/sync-openai-usage.yml`, que corre diariamente a las 00:15
de Lima y también admite ejecución manual. Los secrets cifrados
`OPENAI_ADMIN_KEY`, `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya están
configurados en el repositorio de GitHub. La ejecución manual sobre el SHA
`cc3197a` terminó en `PASS` (run `34934598606`). Los valores no se guardan en
Git ni se exponen al navegador.

Para consultar las métricas locales registradas por DentoBot, sin llamar a OpenAI:

```bash
deno run --allow-read=.env --allow-net scripts/report_ai_metrics.ts 30
```

El argumento indica la cantidad de días y por defecto es 30. El reporte incluye caracteres, palabras, mínimo, máximo, promedio, mediana, p95, tokens, segundos de audio e histograma de tokens por modelo.

Las métricas comerciales de ingresos, conversión y uso ya se exponen mediante
`obtener_kpis_comerciales_dentobot(desde, hasta)`, una RPC de solo lectura que
reutiliza las columnas reales del esquema, distingue `rol_acceso` de
`suscripciones.estado`, excluye exentos mediante `NOT EXISTS` sobre
`estado = 'exenta'` y solo admite `service_role`. El dashboard administrativo
web está publicado como aplicación separada en Vercel y consume únicamente la
Edge Function `admin-metrics`; no consulta tablas directamente. El acceso
administrativo se realiza en `https://panel.example.com/admin` con
Google mediante Supabase Auth. Las rutas `/center` y `/dentist` permanecen
reservadas para una fase posterior.

La RPC usa `pagos.estado = 'aprobado'`, que es la representación interna del
estado externo `approved` de Mercado Pago. El costo de IA visible en el
dashboard es únicamente el importe real devuelto por
`GET /v1/organization/costs` de OpenAI y almacenado en `openai_usage_daily`.
Si no existe una fila de Costs sincronizada dentro del período, el valor es
`null` y la interfaz muestra `No disponible`; nunca se calcula mediante tokens
ni se presenta como cero. No existe atribución del costo real por
tenant/cotización ni tipo de cambio persistido.

### Observabilidad de errores e IA

La observabilidad externa está separada del cálculo de negocio. Sentry puede
recibir errores sanitizados de `telegram-bot`, `mini-app-api`,
`mercadopago-webhook` y `admin-metrics`. Langfuse Cloud US puede recibir spans
OTLP de transcripción, extracción y corrección con modelo, duración, estado y
tokens; no recibe audio, prompts, respuestas, pacientes, procedimientos libres
ni cotizaciones. Ambas integraciones son fail-open y se desactivan sin cambiar
el flujo si faltan sus secretos.

Configura estos nombres únicamente en Supabase Secrets:

```text
SENTRY_DSN
SENTRY_ENVIRONMENT
SENTRY_RELEASE
LANGFUSE_ENABLED
LANGFUSE_PUBLIC_KEY
LANGFUSE_SECRET_KEY
LANGFUSE_BASE_URL=https://us.cloud.langfuse.com
LANGFUSE_SAMPLE_RATE=1
OBSERVABILITY_TIMEOUT_MS=750
```

`OPENAI Costs API` sigue siendo la fuente única del costo real del dashboard y
`ai_usage_events` la fuente operativa de tokens por tenant. No se calculan
costos a partir de las trazas. El contrato y los disparadores de reevaluación
están en [ADR-0020](docs/adr/0020-observabilidad-dual-sentry-langfuse.md).

Para verificar el aislamiento de catálogos sin modificar datos:

```bash
deno run --allow-read=.env --allow-net scripts/verify_multitenant.ts
```

Para ejecutar las pruebas unitarias del motor de precios:

```bash
deno test tests/pricing_service.test.ts
```

Para ejecutar la prueba de contrato de Luna con una orden sintética y sin imprimir secretos:

```bash
deno run --allow-read=.env --allow-net=api.openai.com scripts/test_openai_contract.ts
```

Para verificar el contrato de transcripción con el fixture local documentado:

```bash
deno run --allow-read=.env,audio_prueba_cotizacion.ogg --allow-net=api.openai.com scripts/test_openai_audio_contract.ts
```

La prueba del motor determinista debe pasar completamente antes de desplegar cambios de IA. Las pruebas de integración de OpenAI deben ejecutarse con credenciales válidas y reportar únicamente estado HTTP, forma de la respuesta y códigos técnicos; nunca imprimir claves, prompts completos, respuestas clínicas ni audios.

Para generar datos simulados de un tenant, el script funciona en modo dry-run por defecto. Solo escribe con `--apply` y permite limpiar por `seed_id`:

```bash
deno run --allow-read=.env --allow-net scripts/seed_test_data.ts --dentista-id=<UUID> --n=20
deno run --allow-read=.env --allow-net scripts/seed_test_data.ts --dentista-id=<UUID> --n=20 --apply
deno run --allow-read=.env --allow-net scripts/seed_test_data.ts --seed-id=<UUID> --cleanup --apply
```

Para ejecutar la verificación integral de DentoBot (catálogos, tenants y métricas IA):

```bash
deno run --allow-read=.env --allow-net scripts/verify_project.ts
```

---

## 🔑 Configuración de Variables de Entorno

Configura las siguientes variables en tu archivo `.env` local o en los secretos de Supabase (`supabase secrets set ...`):

| Variable | Descripción | Dónde obtenerla |
| :--- | :--- | :--- |
| `TELEGRAM_BOT_TOKEN` | Token de autenticación del Bot | Abre Telegram, habla con [@BotFather](https://t.me/BotFather), usa `/newbot` y copia el token API. |
| `OPENAI_API_KEY` | Clave API de OpenAI | Ingresa a [platform.openai.com/api-keys](https://platform.openai.com/api-keys), crea una nueva secret key con permisos sobre modelos GPT-5.6. |
| `SUPABASE_URL` | URL de tu instancia de Supabase | En Supabase Dashboard: **Project Settings** > **API** > **Project URL**. |
| `SUPABASE_ANON_KEY` | Llave pública anónima | En Supabase Dashboard: **Project Settings** > **API** > **Project API keys** > `anon` `public`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Llave de administración segura | En Supabase Dashboard: **Project Settings** > **API** > **Project API keys** > `service_role` (Mantener secreta). |
| `MERCADOPAGO_ENVIRONMENT` | `test` o `production` | Configuración server-side; nunca se acepta desde el navegador. |
| `MERCADOPAGO_CHECKOUT_PRO_*_{TEST,PROD}` | Credenciales y secreto de Checkout Pro | Supabase Secrets; nunca Git, frontend o logs. |
| `MERCADOPAGO_WEBHOOK_URL` | URL base del webhook | El backend añade el entorno seleccionado como `mp_env`. |
| `MERCADOPAGO_PASS_*_PRICE_PEN` | Precios server-side de los cuatro pases | Deben coincidir con S/99, S/274, S/524 y S/999. |

---

## 🗄 Base de Datos (Supabase)

Aplica las migraciones ejecutando:
```bash
supabase db push
```
Las migraciones incluyen el catálogo oficial, aislamiento por dentista, RLS,
perfil de clínica, reportes, idempotencia del checkout/webhook y el ledger de
concesiones prepago. No se deben ejecutar manualmente fuera del historial de
migraciones salvo recuperación controlada.

---

## 🚀 Despliegue en Supabase Edge Functions

1. **Vincular el proyecto Supabase:**
   ```bash
   supabase link --project-ref <project-ref>
   ```

2. **Subir los secretos:**
   ```bash
   supabase secrets set TELEGRAM_BOT_TOKEN="tu_token" OPENAI_API_KEY="tu_key"
   ```

3. **Desplegar la Edge Function:**
   ```bash
   supabase functions deploy telegram-bot --no-verify-jwt
   ```

4. **Configurar el Webhook de Telegram:**
   ```bash
   curl -F "url=https://<project-ref>.supabase.co/functions/v1/telegram-bot" https://api.telegram.org/bot<TU_TELEGRAM_BOT_TOKEN>/setWebhook
   ```

---

## 🎨 Design System y tarifario

### Fuente canónica para auditorías

El código vigente se audita contra `origin/main`. La copia local de
`C:\\dev\\personal\\dentobot-mvp` solo puede usarse después de actualizarla
desde `main` y verificar que su SHA y su worktree limpio coinciden con el
remoto. Cada auditoría registra repositorio, rama, SHA, fecha/hora de
`America/Lima` y estado del worktree; sin SHA verificable, sus conclusiones no
son evidencia del estado actual. Los informes sobre commits anteriores se
marcan como históricos.

El estado vigente es **DentoBot — Producción piloto**. “MVP” aparece solo como
referencia histórica.

La Mini App mantiene una identidad azul propia y solo cambia entre modo claro
y oscuro según Telegram. La preferencia `paleta_color` pertenece únicamente a
la cotización PDF y no altera fondos, botones ni textos de la Mini App.

El tarifario HTML oficial usa los tokens documentados en `DESIGN.md`, precios
semánticos, encabezados de tabla accesibles y estilos compatibles con
impresión. El PDF operativo continúa generándose con `pdf-lib` y su lógica de
negocio no se sustituye por impresión HTML.

La Mini App carga sus módulos frontend con URLs versionadas durante el build.
El helper de requests distingue cancelaciones intencionales de timeouts y el
contrato monetario conserva el valor numérico sin reconstruirlo desde una
cadena localizada.

### Contrato vigente de la cotización PDF

La cotización individual muestra la dirección primero y el celular debajo,
ambos con etiquetas claras y sin prefijo `+51` en el teléfono; conserva las
secciones de Doctor(a) y Paciente. El logo ocupa un área amplia sin deformarse,
manteniendo su proporción original. El resumen financiero usa texto negro, con
subtotal, descuento y total en la misma escala; el total se diferencia mediante
negrita y separación visual.

Los nombres largos se envuelven y la tabla puede continuar en varias páginas
con encabezado repetido y numeración. Las observaciones clínicas dejaron de
formar parte del flujo activo de extracción, resumen de Telegram y PDF. Los
datos históricos permanecen almacenados para compatibilidad y trazabilidad,
pero no se borran ni se generan nuevos valores.

El diseño activo de la cotización individual es **Editorial Premium · Aire**:
usa formato A4, espaciado basado en una cuadrícula de 4 pt, logo proporcional,
Inter embebida con subsetting y una jerarquía neutral para los importes. La
incrustación reduce los caracteres transportados sin depender de fuentes
instaladas en el dispositivo; en las pruebas locales el PDF quedó entre 675 y
684 KB para 1 a 40 procedimientos. La preferencia
`paleta_color` aplica únicamente a la banda de marca, el encabezado de tabla y
el acento del resumen financiero. Se conservan las cuatro opciones
`verde-esmeralda`, `azul-profesional`, `azul-marino` y `terracota`; el texto y
los importes siguen siendo legibles y negros donde corresponde.

La optimización de fuentes está en `origin/main` desde el commit `f119692` y
quedó verificada en el entorno remoto mediante el smoke test del 11/09/2026.

## 📄 Licencia
Este proyecto es propiedad confidencial de uso privado para DentoBot — Producción piloto.
Todos los derechos están reservados. No se autoriza copiar, redistribuir,
modificar, sublicenciar o utilizar el código fuera del alcance autorizado por
el propietario. El texto completo se encuentra en [LICENSE.md](LICENSE.md).
