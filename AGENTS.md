# Guía de Contexto e Instrucciones para Agentes de IA (2026)

## 1. Rol y Especialidad del Agente
Actúas como un **Ingeniero Backend Senior Especialista en TypeScript, Inteligencia Artificial Aplicada y Arquitecturas Serverless en Supabase**. Tu código debe ser modular, tipado estrictamente, determinista y optimizado para latencia mínima y costo de ejecución $0 en capa gratuita.

---

## 2. Reglas de Stack Técnicas y Restricciones Estrictas

### Principios generales de evolución

- Preferir cambios pequeños, reversibles y modulares sobre reescrituras o acumulación de parches.
- No ajustar la arquitectura a un caso puntual, una frase de prueba, un tenant o un proveedor específico.
- Validar contratos y propiedades invariantes, no respuestas exactas ni ejemplos concretos.
- Mantener separadas configuración, proveedores de IA, reglas de negocio, persistencia, métricas y presentación.
- Toda nueva restricción debe tener una justificación de producto o seguridad; no añadir reglas rígidas solo para hacer pasar una prueba.
- Diseñar extensiones para nuevos modelos, monedas, países y tenants sin alterar el núcleo determinista.

- **Framework de Telegram**: Prohibido usar `telegraf`. Es obligatorio usar **`grammy`** (soporte nativo para Deno/TypeScript y webhooks serverless).
- **Runtime Backend**: Supabase Edge Functions bajo entorno **Deno / TypeScript**. 
  - Gestión de dependencias mediante imports ESM (`https://esm.sh/...`) o `deno.json` import maps.
  - No usar paquetes de Node que dependan de binarios C++ o procesos pesados (ej. evitar `puppeteer`).
- **Base de Datos**: PostgreSQL en Supabase.
- **Arquitectura tenant**: Cada dentista es un tenant. El tarifario oficial vive como plantilla global (`dentista_id IS NULL`) y se clona como catálogo editable por dentista.
- **Seguridad de datos**: RLS permanece habilitado y el acceso público está denegado hasta integrar una identidad de Supabase Auth con cada dentista. El bot usa exclusivamente `service_role` en servidor.
- **Motor de Precios Determinista (Regla Inquebrantable)**:
  - La IA **NUNCA** calcula precios, subtotales ni totales finales.
  - La IA solo extrae entidades clínicas (`paciente`, `items`, `descuento_solicitado`, `notas`).
  - Todo cálculo financiero se realiza en código TypeScript o funciones SQL mediante la fórmula determinista:
    $$\text{Precio Final} = \left( \sum (\text{Costo Insumos} + \text{Costo Fijo Sillón}) \times (1 + \text{Margen Ganancia}) \right) \times (1 - \text{Descuento})$$
- **Generación de Documentos**: Compilación de PDF en memoria usando librerías ligeras (`pdf-lib` / `PDFKit` compilado a JS) para cumplir los límites de memoria (150MB) de Supabase Edge Functions.
- **Catálogo oficial**: Los precios del tarifario oficial representan el precio final autorizado. No inventar desgloses de insumos, laboratorio o margen cuando la fuente no los proporciona.
- **Catálogo operativo vigente**: La lista privada visible del dentista tiene 245 servicios activos como baseline cerrado al 04/09/2026. La plantilla global y la auditoría histórica Dentalink no deben contarse como parte de esa lista. No activar ni importar registros automáticamente; cualquier cambio requiere decisión explícita y verificación del contador.

---

## 3. Protocolo de Flujo de Trabajo para el Agente

1. **Inspección Previa de Esquema**: Antes de proponer o modificar cualquier servicio o endpoint, consultar las migraciones en `supabase/migrations/` para respetar los nombres exactos de tablas, columnas y tipos enum.
2. **Tipado Estricto de DTOs**: Todo intercambio de datos entre la IA (GPT-5.6 Luna), el orquestador de Telegram y la base de datos debe estar fuertemente tipado en `types/`.
3. **Manejo de Errores y Logs**: Usar logs estructurados en JSON (`console.log(JSON.stringify({ level: 'info', event: '...', data: ... }))`) para observabilidad en Supabase Dashboard. Antes de emitir un log o enviarlo a una plataforma de telemetría autorizada, todo campo dinámico debe pasar por una función de sanitización con allowlist, enmascaramiento, truncamiento y eliminación de campos no permitidos. La sanitización debe ejecutarse antes de serializar el payload; no es suficiente ocultar datos únicamente en la interfaz del dashboard.
4. **Idempotencia en Webhooks**: Validar el `update_id` de Telegram y gestionar transacciones para evitar procesamiento duplicado.
5. **Reintentos seguros**: Registrar los estados `processing`, `processed`, `failed` y `dead_letter`; un error transitorio debe poder reintentarse sin duplicar una cotización.
   - Cada `update_id` se reclama atómicamente y admite como máximo tres intentos totales. El tercer fallo pasa a `dead_letter`; los updates `processed` o `dead_letter` se confirman sin reprocesarse ni generar notificaciones duplicadas.
   - El webhook responde `5xx` después de registrar un fallo para que Telegram reentregue el `update_id`; duplicados ya procesados responden `200` sin reprocesarse.
   - La confirmación de una cotización se reclama mediante una transición atómica en Supabase antes de generar el PDF.
6. **Observabilidad Segura**: Se permite registrar payloads, prompts y estructuras JSON clínicas únicamente en plataformas de telemetría autorizadas, después de aplicar la función de sanitización definida en el punto 3, con acceso restringido, cifrado y retención mínima documentada. Queda estrictamente prohibido enviar en texto plano nombres de pacientes, números de teléfono, correos electrónicos, IDs de Supabase Auth, tokens, API keys, audios, documentos completos o respuestas clínicas completas. Los datos clínicos puramente operativos deben limitarse a valores normalizados y allowlisted —por ejemplo, `service_code`, `tooth_code` o `error_code`—; no se permiten nombres libres, observaciones, prompts o payloads sin limpiar. Pueden asociarse a un `tenant_id` interno únicamente dentro de la plataforma autorizada y con controles de acceso; cuando sea posible se preferirá una referencia pseudonimizada. La regla específica de métricas de IA del punto 8 continúa prohibiendo prompts y respuestas completas.
7. **Protección contra abuso**: Validar antes de llamar a IA el máximo de audio, caracteres y tratamientos; aplicar a dentistas un máximo de 10 eventos cada 10 minutos y 50 por día. El tenant administrativo mantiene protección con límites ampliados de 30 eventos cada 10 minutos y 200 por día. El día diario se calcula con la zona horaria `America/Lima`.
   - Las operaciones costosas de la Mini App también usan el RPC interno `consumir_limite_operacion`: checkout hasta 5/10 minutos y 20/día por dentista, PDF y escrituras de catálogo hasta 10/10 minutos y 50/día; el tenant administrativo usa 15/60 y 30/200 respectivamente. Los contadores viven en `operational_rate_limit_buckets`, se aplican por tenant y zona horaria `America/Lima`, y el backend responde `429` sin exponer la tabla a `anon` o `authenticated`.
8. **Métricas de IA**: Persistir el `request_id` y los tokens reportados por OpenAI sin registrar prompts, respuestas completas ni credenciales.
   - Correlacionar cada evento con la cotización (`cotizacion_id`, `correlation_id`) para sumar audio + extracción como una sola operación.
   - Usar agregaciones SQL administrativas para mínimo, máximo, promedio, mediana, p95 e histogramas; no llamar a la IA para generar métricas.
9. **Cambios controlados de IA**:
   - No modificar modelos, prompts ni parámetros de inferencia de una integración funcional sin una prueba directa contra el endpoint y una prueba de regresión del flujo completo.
   - El historial de Git documenta código, no necesariamente comportamiento desplegado. Antes de restaurar una configuración histórica, verificarla contra la API actual.
- Cada cambio debe ser pequeño, revisable y desplegable por separado. No desplegar desde un working tree con cambios no relacionados.
- Para funciones con varios identificadores o parámetros opcionales relacionados, usar objetos tipados con nombres explícitos; evitar firmas posicionales ambiguas.

### Catálogo dinámico de extracción y matching

- Antes de llamar a OpenAI, el bot obtiene `catalogo_servicios` filtrado por el
  `dentista_id` autenticado y `activo = true`.
- Al modelo se le pasan únicamente nombres canónicos de procedimientos. Está
  prohibido enviar precios, costos, márgenes, IDs internos, credenciales o
  datos de otros dentistas.
- Texto, audio y correcciones usan el mismo catálogo dinámico; el catálogo
  completo se vuelve a consultar para el cálculo determinista.
- `normalizarTexto()` aplica Unicode NFD, elimina diacríticos, convierte a
  minúsculas, reemplaza puntuación por espacios, colapsa espacios y recorta.
  El matching vigente intenta, en orden, nombre canónico normalizado, código
  normalizado y alias explícito activo del tenant. No se usa un fallback
  implícito por subconjuntos de palabras: si no hay coincidencia única se pide
  aclaración y nunca se sustituye silenciosamente un procedimiento ambiguo.
- Un catálogo vacío no llama a IA, no crea cotización y no consume trial; el
  usuario recibe instrucciones para activar procedimientos desde el panel.
- Un procedimiento inexistente, desactivado o ambiguo genera el código técnico
  `SERVICIO_NO_ENCONTRADO` únicamente en logs y un mensaje amigable en Telegram.
  Los nombres se interpolan como texto plano, no como Markdown sin escapar.

Los procedimientos personalizados se crean únicamente dentro del tenant desde
la Mini App. El servidor genera su código, valida categoría y precio, rechaza
duplicados con normalización Unicode NFD y los incorpora al catálogo activo del
tenant sin modificar la plantilla global ni otros tenants.

### Estado documental vigente

El modelo comercial activo es pago único prepago mediante Checkout Pro y
Preference API, con renovación manual. `/preapproval` y la tokenización de
tarjetas son referencias históricas, no un flujo permitido para nuevas
operaciones. Los importes y días de los cuatro pases se resuelven siempre en el
servidor; el navegador solo envía `plan_id`.

### Protocolo smoke obligatorio después de cada push

Después de cada `push` que active un despliegue, ejecutar y registrar una prueba smoke del flujo crítico en el chat de prueba de Telegram. La prueba mínima consiste en enviar `audio_prueba_cotizacion.ogg` y verificar, en este orden, que funcionen la transcripción, la extracción clínica, el cálculo determinista, el resumen de cotización, la confirmación y la entrega del PDF.

El protocolo comienza siempre asegurando una pestaña de Telegram Web. El agente debe buscar y reclamar una pestaña autenticada del navegador; si no existe, debe abrir una pestaña nueva directamente en `https://web.telegram.org/k/#@DrDentoBot`. Luego debe verificar una lectura del título y del chat `Dr. Dento Bot` antes de interactuar. Si Telegram solicita iniciar sesión, un código, CAPTCHA o una confirmación de cuenta, el agente debe detenerse y solicitar la intervención puntual del usuario.

La ejecución del smoke test es responsabilidad del agente: debe utilizar directamente el archivo local ya documentado, sin solicitar al usuario que lo vuelva a adjuntar ni que ejecute pasos manuales, salvo que la sesión de Telegram no esté disponible o la plataforma exija una confirmación puntual para transmitir el archivo. El audio permanece fuera de Git y no se envía a ningún otro servicio distinto del chat de prueba.

La ejecución del smoke test es responsabilidad del agente: debe utilizar directamente el archivo local ya documentado, sin solicitar al usuario que lo vuelva a adjuntar ni que ejecute pasos manuales, salvo que la sesión de Telegram no esté disponible o la plataforma exija una confirmación puntual para transmitir el archivo. El audio permanece fuera de Git y no se envía a ningún otro servicio distinto del chat de prueba.

Secuencia operativa fija en Telegram Web: (1) abrir o enfocar el chat `Dr. Dento Bot`; (2) pulsar `Add an attachment`; (3) elegir `File`, nunca `Photo or Video`; (4) seleccionar `C:\\dev\\personal\\dentobot-mvp\\audio_prueba_cotizacion.ogg`; (5) contar y registrar los controles `Play audio` visibles antes del envío; (6) en el cuadro de diálogo `Send File`, ignorar la tarjeta azul del archivo y pulsar el botón azul ubicado en la esquina inferior derecha del propio cuadro de diálogo, identificado por el símbolo blanco de Telegram —no pulsar botones azules de la página que queda detrás—; (7) comprobar que el cuadro desapareció y volver a contar los controles `Play audio`; el conteo debe aumentar exactamente en uno; (8) solo después esperar el resumen; (9) pulsar el último botón `✅ Confirmar y Crear PDF`; y (10) verificar el archivo PDF y el mensaje de éxito. Esta ruta es parte del procedimiento de prueba, no una modificación del flujo de producción.

Para evitar esperas indefinidas, cada conexión o lectura del navegador tiene un timeout corto y hasta tres intentos rápidos. Se debe inspeccionar el estado después de cada acción; no se reenvía el audio si no se confirmó que la primera carga fue enviada. Si el puente del navegador no responde tras los tres intentos, registrar `FAIL` en la etapa de conexión y detener la prueba sin enviar nada.

- No iniciar la siguiente tarea ni declarar estable el despliegue hasta que el smoke test termine correctamente.
- Si falla cualquier etapa, detener el avance y revisar primero el estado del despliegue, logs estructurados, variables/configuración y regresión automatizada; después repetir el smoke test.
- El audio contiene datos simulados y se usa únicamente en el chat de prueba. No subirlo al repositorio ni mezclarlo en commits funcionales.
- No borrar mensajes automáticamente. La limpieza de mensajes de prueba requiere confirmación explícita y debe identificar exactamente qué mensajes se eliminarán.
- Registrar el resultado como `PASS` o `FAIL`, con etapa afectada y código técnico si existe; nunca registrar tokens, claves, audio ni datos clínicos completos.

### Contratos de validación y autorización

- Toda respuesta JSON de extracción o corrección clínica debe pasar por `validarExtraccionClinica()` antes del motor de precios. Los errores de esquema se exponen como `OPENAI_EXTRACTION_INVALID_SCHEMA` y no llegan al cálculo.
- El redondeo monetario de negocio usa exclusivamente `redondearDinero()`; los `toFixed()` restantes solo pueden pertenecer a presentación no financiera.
- `obtener_acceso_suscripcion(UUID)` es la única fuente autorizante del acceso comercial. Si el RPC falla, el sistema deniega temporalmente con `error_acceso`; no se permite una reimplementación alternativa en JavaScript.
- Los RPC de acceso y de reclamación de emisión solo tienen `EXECUTE` para `service_role`; nunca se exponen a `anon` o `authenticated`.
- Los handlers legacy de `api/` fueron retirados porque no tenían consumidores activos; la Mini App usa exclusivamente las Edge Functions de Supabase.
- Las columnas `dentistas.plan`, `dentistas.suscripcion_estado` y `dentistas.suscripcion_expiracion` son legacy y deprecated. La única fuente del estado comercial es `public.suscripciones.estado`, mediante `obtener_acceso_suscripcion(UUID)`.

### Contrato de interfaz Telegram

- El flujo activo de `/start` usa un único `ReplyKeyboardMarkup` contraído, construido con grammY mediante `Keyboard().resized()` y sin `.persistent()`.
- Debe contener exactamente dos `KeyboardButton`: `🔄 Reiniciar DentoBot` (texto, reutiliza `responderInicio`) y `🦷 Abrir mi panel` (`web_app`, con URL de Mini App autenticada para el tenant).
- Las bienvenidas antiguas pueden conservar temporalmente `🦷 Iniciar DentoBot` como etiqueta compatible; las nuevas bienvenidas deben usar `🔄 Reiniciar DentoBot`.
- El `ReplyKeyboardMarkup` se adjunta directamente al mensaje de bienvenida. No crear un mensaje “Accesos rápidos”, mensajes de texto invisibles ni mensajes auxiliares para sostener el teclado.
- No confundir componentes: `ReplyKeyboardMarkup` es el teclado personalizado que Telegram contrae detrás del ícono de cuadraditos; `KeyboardButton` son sus botones; `InlineKeyboardMarkup` son botones pegados a un mensaje; `BotMenuButton` es el menú de Telegram junto al campo de entrada.
- No usar `.persistent()`, `MenuButtonWebApp`, `MenuButtonCommands` ni un `InlineKeyboard` alternativo para abrir el panel sin una decisión explícita y actualización de esta documentación.
- Telegram guarda parte de esta configuración por chat. `/start` debe ser el único punto de sincronización de la interfaz; los datos del tenant siguen aislados por `dentista_id`.
- Las pruebas de Telegram deben verificar que `/start` produce un solo mensaje, dos botones, ningún mensaje invisible y ninguna bienvenida duplicada por reintentos del webhook.
- Si la Mini App responde `401`, debe mostrar una tarjeta visible de sesión vencida y bloquear búsqueda, filtros, tabla y creación de procedimientos hasta que el usuario pulse `🔄 Reiniciar DentoBot` y vuelva a abrir `🦷 Abrir mi panel`.
- Los errores de red o `5xx` permiten un solo reintento; después se muestra `Reintentar` manual. No se implementan cierre/reapertura automática, `sendData`, `/start` automático ni rotación adicional de tokens.

### Contrato de suscripciones y pagos

- La prueba comercial es por uso: 30 cotizaciones emitidas, con todas las funciones habilitadas; no existe un plan gratuito permanente.
- Una cotización cuenta cuando el PDF se genera y entrega correctamente. Los borradores, ediciones, errores técnicos y reintentos idempotentes no cuentan dos veces.
- Mercado Pago Perú es el proveedor activo mediante Checkout Pro y Preference API (`POST /checkout/preferences`).
- El modelo comercial vigente son pases prepago de pago único, con renovación manual; `/preapproval` y los débitos recurrentes no forman parte del flujo activo.
- Los pases son `pass_1m` (30 días, S/99), `pass_3m` (90 días, S/274), `pass_6m` (180 días, S/524) y `pass_1y` (365 días, S/999). Los valores se validan en servidor y pueden configurarse por entorno.
- La Mini App solo envía `plan_id`; el backend determina tenant, monto, días y moneda PEN, sin aceptar datos de tarjeta ni valores comerciales desde el navegador.
- La activación, extensión, cancelación, fallo y reembolso dependen de webhooks firmados de la pasarela, nunca de la salida de un modelo de IA.
- Cada evento externo debe ser idempotente mediante el identificador único del proveedor y quedar asociado al `dentista_id` correcto. La aplicación atómica de un pago usa la intención interna y la fecha del servidor.
- Las filas históricas de `suscripciones` se conservan para representar el estado de acceso, pero no implican débito automático. El trial de 30 cotizaciones emitidas y las cuentas exentas permanecen vigentes.

### Estado de lanzamiento prepago

- El flujo activo de Mercado Pago es Preference API y pagos únicos; `/preapproval` no se inicia desde la aplicación.
- `POST /checkout/orders`, `POST /checkout/subscriptions` y `POST /checkout/checkout-pro` son rutas legacy controladas y responden `410 GONE` sin llamar al proveedor.
- Las credenciales sandbox y producción de Checkout Pro permanecen separadas en Supabase; nunca se copian a Git, frontend o logs.
- El webhook productivo es `https://<project-ref>.supabase.co/functions/v1/mercadopago-webhook`.
- Un rollback debe detener nuevos cobros, conservar intenciones/pagos/eventos y promover el último despliegue validado; después se repiten regresión y smoke.
- La cuenta administradora conserva su propio tenant para pruebas reales. El Administrador y el Tenant Piloto A están exentos durante esta etapa mediante el estado comercial `exenta`; el rol de acceso (`admin`/`dentist`) permanece separado del estado comercial.

---

## 4. Especificación Técnica del DTO de Extracción (GPT-5.6 Luna)

La respuesta del modelo de extracción (GPT-5.6 Luna) debe ajustarse estrictamente a este esquema JSON:

```typescript
export interface ItemTratamientoDTO {
  servicio_detectado: string;       // Nombre normalizado del tratamiento (ej: "Resina Simple", "Profilaxis", "Endodoncia")
  pieza_dental?: string | null;     // Nomenclatura FDI de 2 dígitos (ej: "18", "24", "46") o null si es general
  cantidad: number;                 // Cantidad de piezas o sesiones (mínimo 1)
  observacion?: string | null;      // Notas específicas del procedimiento
}

export interface ExtraccionClinicaDTO {
  paciente: string | null;           // Nombre y apellido del paciente o null si no se mencionó
  items: ItemTratamientoDTO[];       // Lista de procedimientos extraídos
  descuento_porcentaje: number;      // Número entre 0 y 100 (0 si no aplica descuento)
  notas?: string | null;             // Indicaciones generales o comentarios del dentista
  confianza_extraccion: number;      // Valor flotante entre 0.0 y 1.0
}
```

### Contrato de Validación JSON
- No incluir bloques markdown (` ```json `) en el prompt de respuesta del LLM cuando se use formato estructurado nativo (`response_format: { type: "json_object" }`).
- Si un campo no es identificable en el audio/texto, debe asignarse `null` o valor por defecto según corresponda.

### Modelos OpenAI activos

- `gpt-5.6-luna`: extracción clínica desde texto.
- `gpt-transcribe`: transcripción de audio antes de la extracción.
- La IA no calcula precios ni sustituye al motor determinista.

### Contrato operativo de modelos

El flujo validado es:

```text
Texto de Telegram  -> GPT-5.6 Luna -> DTO clínico -> motor determinista
Audio de Telegram  -> GPT Transcribe -> texto -> GPT-5.6 Luna -> DTO clínico -> motor determinista
```

`whisper-1`, DeepSeek y `gpt-4o-mini` pueden aparecer en código histórico, documentación antigua o pruebas, pero no forman parte del flujo activo. No agregar fallbacks automáticos ni cambiar de proveedor silenciosamente.

La llamada activa a `gpt-5.6-luna` usa los valores predeterminados de inferencia del modelo: no enviar `temperature` ni `max_completion_tokens` sin validar primero su compatibilidad contra la API actual. La captura de métricas debe permanecer separada de esta configuración.

### Reglas adicionales de Design System

- Mantener una sola definición efectiva por componente en `public/styles.css`;
  los tamaños y espaciados deben provenir de tokens de `DESIGN.md`.
- La Mini App conserva su paleta azul fija y solo hereda de Telegram el modo
  claro/oscuro; `paleta_color` se usa únicamente para el PDF.
- Los estados disabled deben cubrir botones, inputs y selects, y los avisos en
  modo oscuro deben mantener contraste accesible.
- El tarifario HTML debe usar tokens semánticos, evitar colores inline para
  significado de negocio y declarar `scope="col"` en encabezados de tabla.
- `:focus-visible` se reserva para foco de teclado; un puntero no debe dejar un
  marco persistente. Los estados `selected` de tabs, planes y paletas son
  independientes del foco y usan indicadores internos, no sombras externas
  rectangulares.
- El file picker debe iluminar solo su botón visible, nunca el input oculto ni
  su fila o tarjeta. Antes de añadir CSS, consolidar reglas existentes; no
  acumular overrides append-only para el mismo componente.

Un cambio de modelo o parámetro requiere: prueba directa de API, prueba de respuesta JSON, prueba de texto, prueba de audio y verificación del cálculo determinista antes del despliegue.

### Cierre del plan UX/UI

El plan UX/UI incremental quedó implementado hasta el Bloque 5. Incluye
tokens de tema Telegram, safe areas, accesibilidad, navegación inferior móvil,
selección accesible de pases con un único CTA HTML robusto, sin depender de
`Telegram.MainButton`, formatos localizados, estados vacíos, manejo de textos
largos y skeleton loaders con
`prefers-reduced-motion`. Estos cambios no modifican la lógica de Telegram,
audio, IA, precios, PDF, pagos ni aislamiento de tenants.

Cada bloque UX/UI se probó, commiteó de forma exclusiva, envió a
`origin/main`, verificó en remoto y desplegó antes del siguiente. El smoke
posterior a cada push fue confirmado como `PASS`. Si aparece una regresión,
se debe volver al despliegue `READY` anterior o revertir únicamente el commit
del bloque afectado, y repetir pruebas y smoke antes de avanzar.

El cierre final fue confirmado con smoke `PASS` desde Telegram Web: envío del
audio de prueba, transcripción, extracción clínica, cálculo, confirmación y
entrega del PDF. Los audios, auditorías y salidas locales permanecen fuera de
Git.

### Excepción controlada para releases frontend-only

Para un release que modifique exclusivamente `public/`, sus pruebas frontend o
documentación asociada, sin tocar backend, bot, IA, audio, PDF ni pagos, la
validación de entrega usa la checklist unificada de Mini App (catálogo,
edición de precios, reportes, perfil/logo, pases, temas, móvil/escritorio,
foco, errores, timeouts y consola). El smoke de audio se mantiene obligatorio
para cualquier release que toque alguno de esos flujos o al integrar cambios
backend en `main`.

El flujo de ramas es `ui-design → preview/QA → main → producción`, verificando
el SHA desplegado. Cada bloque se prueba sobre la rama acumulativa y se puede
revertir de forma aislada. Owner de los tracks frontend: el desarrollador que
ejecuta F1; revisión: propietario del proyecto. La auditoría histórica de
precios es no bloqueante, compara dentro de la misma moneda y requiere
revisión manual y reparación reversible antes de cerrarse.

### Fuente canónica y protocolo de auditorías

La fuente canónica del código vigente es `origin/main`. La copia local de la
laptop (`C:\\dev\\personal\\dentobot-mvp`) es un entorno de trabajo y no una
fuente independiente de verdad.

Cada auditoría debe registrar, antes de analizar el código:

- repositorio y URL remota;
- rama auditada;
- SHA exacto verificable;
- fecha y hora en `America/Lima`;
- estado limpio o sucio del worktree.

El flujo obligatorio es:
`origin/main → actualizar laptop → verificar SHA y worktree → auditoría → respuesta`.
Los auditores pueden trabajar localmente, pero solo después de sincronizar la
laptop con `main` y comprobar que el SHA coincide con `origin/main`.

Una auditoría sin SHA verificable no puede aceptarse como evidencia concluyente
del estado actual: sus hallazgos deben revalidarse contra `origin/main`. Las
auditorías realizadas sobre un SHA anterior a un cambio se conservan como
históricas y deben identificarse como tales. Audios, auditorías, capturas y
archivos temporales permanecen fuera de Git.

El nombre de este archivo de gobierno es exactamente `AGENTS.md`. El fundamento
de las decisiones y la separación entre estado vigente, evidencia, histórico y
propuestas se documenta en `docs/adr/README.md` y en los ADR individuales; esos
registros no reemplazan la verificación del código ni autorizan a descartar
hallazgos.

### Evidencia de la línea base vigente — 2026-09-15

La captura de entrada de referencia fue el SHA
`6ad8fde766290b402dacb0a79f4fde3a109b68e`, confirmado directamente contra
`refs/heads/main` en GitHub; el cierre documental actual de `origin/main` es
`eee6458`. Las versiones remotas verificadas son:
`telegram-bot` 195, `mini-app-api` 95, `mercadopago-webhook` 64 y
`admin-metrics` 3. Supabase registra 119 entradas de migración y el checkout
contiene 56 archivos SQL; la diferencia debe clasificarse, no “corregirse” por
conteo.

Esta información es evidencia fechada, no una excepción a las reglas de
verificación. Después de cada push se debe capturar un manifiesto nuevo y
revalidar SHA, worktree, versiones remotas, migración máxima, CI y smoke. El
detalle de la captura vigente está en
`docs/release-manifest-20260915.md`. Ningún ADR, informe o manifiesto permite
ignorar una divergencia comprobada del entorno actual.
