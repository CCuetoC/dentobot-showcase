# Guía maestra de observabilidad para SaaS, AI SaaS y agentes

**Versión:** 1.0
**Fecha de referencia:** 2026-09-20
**Estado:** Plantilla reusable y agnóstica al stack

## 0. Cómo usar esta guía

Esta guía describe un método reutilizable para incorporar observabilidad en:

- un SaaS tradicional;
- un producto con IA generativa;
- un sistema de agentes que usa herramientas externas;
- un producto multi-tenant;
- un backend monolítico, serverless, edge, contenedorizado o híbrido.

La guía es deliberadamente independiente de:

- lenguaje y runtime;
- proveedor de nube;
- framework web;
- base de datos;
- cola o sistema de jobs;
- proveedor de errores;
- proveedor de trazas de IA;
- proveedor de modelos;
- proveedor de pagos.

Sentry y Langfuse aparecen únicamente como adaptadores de referencia porque
son los proveedores usados en la implementación inicial de DentoBot. Pueden
reemplazarse por otros servicios compatibles sin cambiar el modelo conceptual,
la política de datos ni las pruebas.

La guía no exige crear una base de datos, una cola, un colector OpenTelemetry o
un dashboard central. Esas piezas se agregan solo cuando el volumen, el riesgo
o los requisitos operativos lo justifican.

### 0.1 Resultado que debe producir cada adopción

Al terminar, el equipo debe poder responder de forma segura:

1. ¿Qué ocurrió?
2. ¿En qué proyecto, entorno, versión, servicio y etapa ocurrió?
3. ¿Qué operación o ejecución estaba en curso?
4. ¿Cuánto tardó y cuántos reintentos tuvo?
5. ¿Qué proveedor, modelo o herramienta participó?
6. ¿Qué consumo técnico reportó el proveedor?
7. ¿Cuál fue el costo real informado por el proveedor, si existe una fuente
   oficial?
8. ¿La incidencia afecta a un tenant, a varios o a todo el sistema?
9. ¿La telemetría está completa, atrasada, fallando o desactivada?
10. ¿Se puede investigar el incidente sin exponer datos del usuario?

### 0.2 Regla de adaptación

Para reutilizar el documento en otro proyecto:

1. Copiarlo al repositorio o al sistema de documentación del nuevo proyecto.
2. Completar la ficha de proyecto de la sección 18.
3. Elegir proveedores y adaptadores, sin copiar decisiones específicas de
   DentoBot.
4. Crear un ADR del nuevo proyecto para las decisiones que no sean iguales.
5. Eliminar los ejemplos que no apliquen.
6. No copiar secretos, URLs privadas, IDs de proyecto, nombres de tenants ni
   contratos comerciales del proyecto de origen.

---

## 1. Qué es observabilidad

La observabilidad es la capacidad de inferir el estado interno de un sistema a
partir de señales externas y correlacionadas. Para un SaaS moderno normalmente
incluye:

- **Logs:** eventos estructurados de una operación.
- **Errores:** excepciones agrupadas, clasificadas y alertables.
- **Trazas:** recorrido de una solicitud, generación, job o ejecución de
  agente a través de varios componentes.
- **Métricas técnicas:** latencia, errores, throughput, reintentos, saturación
  y disponibilidad.
- **Métricas de negocio:** cotizaciones, documentos, usuarios activos,
  conversiones, pagos, límites y estados de uso.
- **Uso y costos:** tokens, unidades, almacenamiento, invocaciones y costos
  reales del proveedor.
- **Auditoría:** quién ejecutó una acción administrativa y qué resultado tuvo,
  sin conservar datos innecesarios.

Estas señales no son intercambiables. Un error tracker no es una fuente de
facturación; una traza de IA no es una base de pacientes; un contador de tokens
no es necesariamente un costo cobrado.

### 1.1 Modelo de capas

```text
                 Observabilidad del producto
                              |
       +----------------------+----------------------+
       |                      |                      |
       v                      v                      v
  Salud técnica        Operación del negocio       Consumo y costo
       |                      |                      |
  logs / errores /      métricas / estados /      tokens / unidades /
  traces / runtime      auditoría / SLOs          facturación real
       |                      |                      |
       +----------------------+----------------------+
                              |
                    dashboard y alertas
```

---

## 2. Principios de arquitectura

### 2.1 La observabilidad nunca debe ser una dependencia crítica

Un proveedor de telemetría puede estar caído, lento, mal configurado o sin
cuota. En esos casos:

- la operación principal debe terminar según sus propias reglas;
- la telemetría debe aplicar timeout y cancelación;
- el reporter debe ser `fail-open`, salvo que exista una razón regulatoria
  explícita para bloquear una operación;
- no se deben reintentar llamadas de IA, pagos o herramientas únicamente porque
  falló la observabilidad;
- el sistema debe mostrar que la telemetría está atrasada o desactivada.

### 2.2 La privacidad se implementa por allowlist

No se debe enviar el payload completo y confiar en una limpieza posterior. El
reporter construye un objeto nuevo con campos permitidos y descarta todo lo
 demás. La sanitización debe ocurrir antes de serializar el evento.

### 2.3 Las fuentes de verdad permanecen separadas

Cada indicador tiene una fuente canónica:

| Indicador | Fuente canónica |
|---|---|
| Error de ejecución | Proveedor de errores o logs del runtime |
| Latencia | Métrica/traza del servicio |
| Tokens | Respuesta del proveedor de IA o almacenamiento operativo |
| Costo real | API de costos/facturación del proveedor |
| Estado de pago | Proveedor de pagos + persistencia interna idempotente |
| Uso por tenant | Contadores operativos autorizados |
| Estado de acceso | Reglas de negocio y persistencia del producto |
| Auditoría | Registro interno de acciones autorizadas |

Una herramienta puede mostrar una estimación, pero la interfaz debe etiquetarla
como `estimada`. Nunca debe mostrarse un cálculo local como `costo real`.

### 2.4 La correlación no debe revelar identidad

Cada operación recibe una correlación técnica. Tenant, usuario y recursos se
representan en telemetría mediante referencias pseudonimizadas o agregados. No
se usa el correo, teléfono, nombre o ID de autenticación como tag.

### 2.5 Cada release debe ser comprobable

La observabilidad solo es útil si se sabe qué código produjo un evento. Cada
evento debe poder asociarse a:

- proyecto;
- ambiente;
- rama o canal de despliegue, cuando aplique;
- versión o release;
- SHA o identificador de artefacto, cuando exista;
- servicio o función;
- fecha y hora con zona horaria documentada.

### 2.6 Cambios pequeños, reversibles y medibles

La instrumentación no debe mezclarse innecesariamente con pagos, migraciones,
catálogo, IA o frontend. Cada bloque debe tener:

- cambio acotado;
- pruebas propias;
- commit identificable;
- despliegue controlado;
- rollback;
- evidencia de validación.

---

## 3. Arquitectura agnóstica al stack

### 3.1 Componentes lógicos

La implementación mínima tiene estos componentes lógicos, que pueden vivir en
un solo módulo o en varios paquetes:

```text
Entrada del sistema
HTTP / webhook / UI / job / mensaje / cron
                 |
                 v
        Contexto de operación
 correlation_id + environment + release
                 |
                 v
          Código de negocio
                 |
       +---------+---------+
       |                   |
       v                   v
   Proveedor IA       Proveedor externo
       |             pagos / storage / API
       +---------+---------+
                 |
                 v
        Adaptador común de observabilidad
       /        |          |            \
      v         v          v             v
   Logs      Errores    Trazas IA      Métricas
                                           |
                                           v
                               Costos y dashboard
```

### 3.2 Puertos y adaptadores

El núcleo del producto no debe importar directamente un SDK en todos los
servicios. Se recomienda definir puertos conceptuales:

```ts
interface ErrorReporter {
  capture(error: SafeErrorEvent): Promise<void>;
}

interface TraceReporter {
  startSpan(input: SafeSpanInput): SafeSpanHandle;
}

interface MetricsSink {
  record(point: SafeMetricPoint): Promise<void>;
}

interface CostSource {
  getCostSnapshot(query: CostQuery): Promise<CostSnapshot>;
}

interface CorrelationFactory {
  create(): string;
  child(parent: string): string;
}
```

En lenguajes que no usan interfaces, se puede utilizar un módulo, protocolo,
trait, clase abstracta o funciones puras equivalentes. Lo importante es que el
código de negocio no dependa de una base de datos o proveedor concreto.

### 3.3 Base de datos agnóstica

La guía no presupone PostgreSQL, Neon, Supabase, MySQL, SQLite, DynamoDB,
MongoDB, Redis ni otro motor.

Si el proyecto necesita persistir métricas o auditoría, definir un puerto como:

```ts
interface OperationalMetricsStore {
  recordUsage(event: UsageEvent): Promise<void>;
  getUsage(query: UsageQuery): Promise<UsageAggregate>;
  getLastSync(source: string): Promise<SyncStatus | null>;
}
```

Cada base de datos tendrá un adaptador separado. El plan no exige:

- una tabla universal de telemetría;
- SQL específico;
- triggers;
- extensiones del motor;
- una migración de esquema;
- mezclar métricas operativas con datos de negocio.

Cuando el volumen sea pequeño, se puede usar la persistencia existente. Cuando
el volumen crezca, se puede usar un almacén de métricas, eventos, series de
tiempo o un colector dedicado. La decisión debe depender de carga, retención,
costo y requisitos de auditoría, no de una preferencia por una base concreta.

### 3.4 Runtime agnóstico

#### Serverless o Edge

- reporter HTTP pequeño;
- timeout estricto;
- sin procesos persistentes;
- sin asumir que se puede hacer trabajo después de responder;
- considerar que una llamada de observabilidad puede competir con el tiempo de
  la función.

#### Contenedores o servidores persistentes

- SDK o exportador OpenTelemetry si es compatible;
- buffer en memoria con límite pequeño;
- flush controlado al cerrar una solicitud o mediante worker;
- no perder el comportamiento `fail-open`.

#### Jobs y colas

- propagar `correlation_id`, `parent_id` y `attempt`;
- registrar `queued`, `started`, `succeeded`, `failed`, `dead_letter`;
- no generar una traza nueva sin relación con el evento padre.

#### Frontend

- instrumentar solo errores de interfaz y rendimiento necesarios;
- no enviar tokens privados, datos clínicos ni estado completo de autenticación;
- nunca poner credenciales de proveedor server-side en el navegador;
- preferir enviar un código técnico al backend para que este capture el evento.

---

## 4. Modelo de datos común

Los nombres pueden cambiar por lenguaje, pero el significado debe permanecer.

### 4.1 Contexto de operación

```ts
interface OperationContext {
  project: string;
  service: string;
  functionName?: string;
  environment: string;
  release?: string;
  sha?: string;
  region?: string;
  stage?: string;
  correlationId: string;
  parentCorrelationId?: string;
  tenantRef?: string;
  actorRef?: string;
  inputKind?: "text" | "audio" | "image" | "file" | "tool" | "api";
}
```

### 4.2 Error seguro

```ts
interface SafeErrorEvent {
  context: OperationContext;
  errorCode: string;
  category: "validation" | "authorization" | "dependency" | "database" |
    "provider" | "timeout" | "rate_limit" | "unknown";
  severity: "info" | "warning" | "error" | "fatal";
  retryable: boolean;
  durationMs?: number;
  attempt?: number;
  provider?: string;
  requestId?: string;
}
```

El error original puede conservarse en el proceso local únicamente si el
entorno y la política lo permiten. Al enviarlo a un proveedor externo debe
transformarse en un código, mensaje técnico allowlisted o stack sanitizado.

### 4.3 Span o generación segura

```ts
interface SafeSpanInput {
  context: OperationContext;
  name: string;
  kind: "http" | "database" | "llm" | "tool" | "retrieval" | "job" |
    "approval" | "custom";
  status: "running" | "success" | "error" | "timeout" | "cancelled";
  durationMs?: number;
  provider?: string;
  model?: string;
  requestId?: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  retryCount?: number;
  errorCode?: string;
  itemCount?: number;
}
```

No se añaden campos `prompt`, `completion`, `audio`, `input`, `output` o
`payload` a este contrato común. Si un proyecto necesita diagnosticar
contenido, debe abrir una decisión específica de privacidad y no ampliar la
allowlist por comodidad.

### 4.4 Métrica segura

```ts
interface SafeMetricPoint {
  name: string;
  value: number;
  unit: "count" | "milliseconds" | "bytes" | "tokens" | "currency" |
    "percent";
  timestamp: string;
  context: Pick<OperationContext, "project" | "service" | "environment" |
    "release" | "tenantRef">;
  dimensions?: Record<string, string | number | boolean>;
}
```

Las dimensiones deben tener cardinalidad controlada. No se deben usar IDs de
usuario, URLs completas o mensajes como dimensiones.

### 4.5 Snapshot de costos

```ts
interface CostSnapshot {
  provider: string;
  scope: "organization" | "project" | "environment";
  periodStart: string;
  periodEnd: string;
  amount: number | null;
  currency: string | null;
  source: "provider_api" | "provider_export" | "unavailable";
  status: "current" | "stale" | "failed" | "unavailable";
  fetchedAt: string;
  sourceRequestId?: string;
  errorCode?: string;
}
```

`source: provider_api` y `status: current` son los únicos valores que
permiten presentar un importe como costo real. Si el proveedor no entrega el
importe, se muestra `no disponible` o `estimado`, nunca se rellena con una
fórmula no validada.

---

## 5. Política de datos

### 5.1 Clasificación mínima

Cada proyecto debe clasificar los datos antes de instrumentar:

| Clase | Ejemplos | Tratamiento |
|---|---|---|
| Público | versión pública, nombre de operación | Puede aparecer en métricas |
| Interno | códigos técnicos, latencia, estado | Solo herramientas autorizadas |
| Confidencial | tenant, uso, costo, IDs internos | Pseudonimizar y restringir |
| Sensible | PII, salud, audio, pagos, secretos | No enviar por defecto |

La clasificación debe considerar la regulación y el contexto del producto. Un
nombre de servicio puede ser operativo en un proyecto y sensible en otro.

### 5.2 Allowlist predeterminada

Se permite enviar, tras validación y truncamiento:

- proyecto, servicio, función, entorno, release, SHA y región;
- operación, etapa, proveedor, modelo y tipo de entrada;
- estado, severidad, categoría y código técnico;
- latencia, duración, tamaño, cantidad de elementos y número de reintentos;
- tokens de entrada, salida y total reportados por el proveedor;
- request ID del proveedor si cumple un formato seguro;
- referencias pseudonimizadas de tenant, actor y correlación;
- versión de prompt o esquema, pero no el prompt;
- número de herramientas, pasos, aprobaciones y resultados agregados.

### 5.3 Denylist obligatoria

No enviar a plataformas externas, colectores centrales ni logs compartidos:

- nombres, teléfonos, correos, direcciones o documentos de personas;
- IDs de autenticación, Telegram, CRM, historia clínica o paciente;
- API keys, access tokens, cookies, DSN privados y secretos;
- tarjetas, CVV, tokens de pago o payloads de webhooks;
- audio, imágenes, documentos, archivos o cuerpos HTTP completos;
- prompts, respuestas completas, mensajes de usuario y texto libre;
- chain of thought, razonamiento privado o mensajes ocultos del agente;
- argumentos y resultados completos de herramientas;
- variables de entorno o configuraciones completas.

### 5.4 Sanitización

La función de sanitización debe:

1. recibir un objeto interno, no un string ya serializado;
2. seleccionar campos por allowlist;
3. validar tipos y rangos;
4. eliminar saltos de línea, caracteres de control y valores inesperados;
5. truncar cadenas y colecciones;
6. sustituir o eliminar campos prohibidos;
7. pseudonimizar referencias con HMAC;
8. limitar el tamaño total del evento;
9. devolver un objeto nuevo;
10. serializar solo después de terminar la sanitización.

Ocultar un valor en la interfaz del proveedor no es sanitización. Registrar un
payload completo en un log y confiar en que el dashboard lo oculte también es
incorrecto.

### 5.5 Pseudonimización

- Usar HMAC-SHA-256 con un secreto específico del proyecto y ambiente.
- No usar un hash simple de emails, teléfonos o IDs enumerables.
- No incluir el valor original junto a la referencia.
- Mantener una referencia estable durante el periodo necesario para investigar.
- Documentar qué ocurre al rotar el secreto.
- No usar la pseudonimización para sustituir autorización o aislamiento.

---

## 6. Correlación y propagación de contexto

### 6.1 Crear la correlación en el borde

En cada entrada HTTP, webhook, mensaje, job o comando:

1. aceptar un ID externo solo si cumple formato y límites;
2. crear uno nuevo si no existe;
3. no confiar en un tenant enviado por el cliente;
4. resolver tenant y actor mediante autenticación/autorización;
5. generar una referencia pseudonimizada para telemetría;
6. propagar el contexto a servicios internos y proveedores.

### 6.2 Propagar sin filtrar secretos

La correlación puede viajar en headers o metadata interna, pero nunca debe
mezclarse con:

- tokens de acceso;
- claves de proveedor;
- cookies;
- parámetros de pago;
- contenido clínico o mensaje del usuario.

### 6.3 Jobs, colas y reintentos

Cada intento debe conservar:

- `correlation_id` original;
- `parent_id` o referencia de la etapa anterior;
- `attempt` entero;
- estado del job;
- timestamps de cola, inicio y término.

Los reintentos no deben crear un nuevo tenant ni una nueva operación comercial.
La traza puede tener un span por intento, pero el dashboard debe poder agrupar
los intentos bajo una operación lógica.

### 6.4 Proveedores de IA

Conservar, cuando el proveedor lo entregue y sea seguro:

- request ID;
- modelo;
- versión del proveedor;
- tokens;
- estado y error;
- duración.

No conservar por defecto el prompt ni la respuesta. Si se necesita una
comparación de prompts, guardar una versión o un hash con clave, nunca el texto
original en la plataforma externa.

---

## 7. Secretos y configuración

Esta sección debe completarse por proyecto. Los nombres son convenciones; no
son una obligación del proveedor.

### 7.1 Reglas de almacenamiento

- `.env.example` contiene nombres y valores vacíos o claramente ficticios.
- `.env`, `.env.local`, archivos exportados y tokens reales nunca se suben a
  Git.
- Los secretos se configuran en el secret manager del entorno de ejecución.
- Las claves de CI se guardan en el secret manager de CI, separado del runtime.
- El frontend solo recibe variables explícitamente públicas.
- No imprimir secretos, DSN completos, headers de autenticación ni respuestas
  del secret manager.
- Cada ambiente debe poder usar proyectos y credenciales independientes.
- Registrar quién puede leer o rotar cada secreto.

### 7.2 Inventario genérico

| Variable conceptual | Obligatoria | Dónde se usa | Alcance | Rotación |
|---|---:|---|---|---|
| `OBSERVABILITY_ENABLED` | Sí | Backend | Proyecto/ambiente | Baja |
| `OBSERVABILITY_ENVIRONMENT` | Sí | Backend | Ambiente | Baja |
| `OBSERVABILITY_RELEASE` | Recomendada | Backend/CI | Release | Cada despliegue |
| `OBSERVABILITY_TIMEOUT_MS` | Sí | Backend | Proyecto | Baja |
| `OBSERVABILITY_MAX_EVENT_BYTES` | Sí | Backend | Proyecto | Baja |
| `OBSERVABILITY_SAMPLE_RATE` | Recomendada | Backend | Ambiente | Según volumen |
| `CORRELATION_HMAC_SECRET` | Sí si hay tenantRef | Backend | Proyecto/ambiente | Planificada |
| Error provider DSN/key | Según proveedor | Backend | Proyecto/ambiente | Según proveedor |
| Error provider CI token | Solo CI | CI | Proyecto | Frecuente |
| Trace provider public key | Según proveedor | Backend | Proyecto/ambiente | Según proveedor |
| Trace provider secret key | Según proveedor | Backend | Proyecto/ambiente | Planificada |
| Trace OTLP headers | Si aplica | Backend | Proyecto/ambiente | Planificada |
| Cost provider credential | Si se mide costo real | Backend/worker | Organización/proyecto | Planificada |
| Database/metrics credential | Si se persiste | Backend/worker | Servicio | Planificada |
| Central dashboard ingest key | Si existe | Backend | Proyecto → central | Planificada |
| Webhook signing secret | Si existe | Backend | Proveedor | Según proveedor |

### 7.3 Variables de ejemplo

```text
OBSERVABILITY_ENABLED=true
OBSERVABILITY_ENVIRONMENT=production
OBSERVABILITY_RELEASE=
OBSERVABILITY_TIMEOUT_MS=750
OBSERVABILITY_MAX_EVENT_BYTES=65536
OBSERVABILITY_SAMPLE_RATE=1
CORRELATION_HMAC_SECRET=

ERROR_PROVIDER_DSN=
ERROR_PROVIDER_ENVIRONMENT=production
ERROR_PROVIDER_RELEASE=
ERROR_PROVIDER_CI_TOKEN=

AI_TRACE_ENABLED=false
AI_TRACE_PUBLIC_KEY=
AI_TRACE_SECRET_KEY=
AI_TRACE_BASE_URL=
AI_TRACE_SAMPLE_RATE=1

REAL_COST_PROVIDER_API_KEY=
REAL_COST_PROVIDER_ORG_ID=
REAL_COST_PROVIDER_PROJECT_ID=
REAL_COST_BASE_URL=
```

Los nombres `ERROR_PROVIDER_*`, `AI_TRACE_*` y `REAL_COST_*` son abstractos.
En una implementación concreta pueden mapearse a `SENTRY_*`, `LANGFUSE_*` o al
proveedor elegido. No mezclar el token de CI del proveedor de errores con el
DSN/runtime key; cumplen funciones distintas.

### 7.4 Separación por ambiente

Mantener, como mínimo:

```text
development / local
preview / staging
production
```

Cada ambiente debe tener:

- nombre inequívoco;
- proyecto o namespace correcto en cada proveedor;
- credenciales separadas cuando sea posible;
- retención y sampling apropiados;
- acceso restringido;
- release identificable.

Un evento de staging no debe contaminar los indicadores de producción ni
disparar una alerta de negocio real.

---

## 8. Adaptadores de proveedores

El núcleo de la guía es agnóstico; esta sección explica cómo encajar
proveedores concretos.

### 8.1 Adaptador de errores: Sentry como referencia

Sentry puede implementarse mediante SDK compatible con el runtime o mediante
su protocolo HTTP oficial cuando el SDK no sea adecuado.

Configuración recomendada:

- `sendDefaultPii: false` o equivalente;
- captura manual en los límites de cada función;
- `beforeSend` o sanitización equivalente;
- tags solo de función, etapa, ambiente, release y referencias seguras;
- sin captura automática de consola;
- sin bodies HTTP completos;
- sin `setUser` con correo, Telegram o IDs de Auth;
- agrupación por `errorCode` y etapa;
- un evento por error lógico.

El DSN no debe tratarse como una clave privada de base de datos, pero tampoco
debe escribirse en logs ni distribuirse indiscriminadamente. El token de CI
para releases o source maps debe permanecer solo en CI.

### 8.2 Adaptador de trazas de IA: Langfuse como referencia

Langfuse puede utilizarse mediante su SDK si el runtime y la configuración de
privacidad son compatibles. Si el SDK captura prompts/completions por defecto
o solo está diseñado para otro runtime, utilizar OTLP/HTTP o un exportador
explícito.

Enviar únicamente:

- nombre de operación;
- tipo de span/generation;
- proveedor y modelo;
- estado, duración y reintentos;
- tokens reportados;
- request ID seguro;
- referencias pseudonimizadas;
- versión de prompt/esquema, nunca el prompt.

No habilitar captura automática de inputs/outputs sin una revisión separada de
privacidad, retención y acceso.

### 8.3 Adaptador de costos de proveedor de IA

El costo real debe extraerse del endpoint de costos/facturación o export oficial
del proveedor. El adaptador debe:

- ejecutarse solo en backend o worker autorizado;
- utilizar paginación y cursor del proveedor;
- guardar periodo, importe, moneda, timestamp y estado;
- registrar `last_successful_sync_at`;
- diferenciar `current`, `stale`, `failed` y `unavailable`;
- no llamar a la IA para calcular el importe;
- no mostrar un dato viejo como actual.

Los tokens por tenant pueden venir de la respuesta del modelo y persistirse en
la fuente operativa del proyecto. Esa métrica no sustituye la facturación del
proveedor.

### 8.4 Adaptadores alternativos

El mismo patrón puede implementarse con:

- otro error tracker;
- un colector OpenTelemetry;
- otro sistema de trazas LLM;
- logs del proveedor cloud;
- un almacén de métricas propio;
- una API de costos diferente;
- un sistema de auditoría interno.

La sustitución debe afectar principalmente al adaptador y a la configuración,
no a las reglas de negocio ni a la política de datos.

---

## 9. Instrumentación por tipo de producto

### 9.1 SaaS tradicional

Instrumentar:

- entrada y salida de solicitudes;
- autenticación y autorización como estados, no credenciales;
- lecturas y mutaciones relevantes;
- errores de dependencias;
- bases de datos como operación y duración, nunca query con datos;
- colas y tareas programadas;
- pagos, webhooks e idempotencia;
- límites de uso y rate limit;
- exportaciones y acciones administrativas.

No instrumentar todos los getters triviales si no aportan diagnóstico. Reducir
cardinalidad antes de habilitar métricas de alto volumen.

### 9.2 AI SaaS

Para cada llamada de IA registrar:

- operación;
- etapa (`transcription`, `extraction`, `generation`, `correction`, etc.);
- proveedor y modelo;
- duración;
- estado;
- tokens de entrada, salida y total;
- request ID;
- código de error;
- número de reintentos;
- referencia de correlación.

No cambiar prompts, parámetros, modelo o esquema de respuesta solo para
obtener mejores trazas. La instrumentación debe ser transparente para el
negocio.

### 9.3 Agents-as-a-Service

Modelar una ejecución como:

```text
agent_run
  ├── model_call
  ├── retrieval
  ├── tool_call
  ├── human_approval
  ├── retry / wait
  └── final_result
```

Registrar por span:

- herramienta o proveedor;
- estado y duración;
- número de pasos;
- intentos;
- tokens/unidades;
- aprobación requerida o concedida;
- error técnico.

No registrar:

- razonamiento privado;
- argumentos completos;
- resultados completos;
- secretos devueltos por una herramienta;
- instrucciones internas o contenido de usuario.

Toda herramienta con efectos externos debe tener autorización, idempotencia,
límite de tiempo, límite de costo y modo de prueba cuando sea posible.

### 9.4 Aplicaciones multi-tenant

- Resolver el tenant en servidor.
- Aplicar autorización en todas las lecturas y mutaciones.
- No usar texto de usuario, email o nombre para clasificar tenants.
- Pseudonimizar tenant y actor en proveedores externos.
- Agregar métricas por tenant con límites de cardinalidad.
- Probar acceso cross-tenant negativo.
- No permitir que el dashboard global se convierta en una vía de acceso a los
  datos originales.

---

## 10. Métricas, SLOs y alertas

### 10.1 Métricas técnicas mínimas

- tasa de errores por servicio y operación;
- p50, p95 y p99 de latencia;
- timeouts y cancelaciones;
- retries y dead letters;
- throughput;
- consumo de memoria, CPU o duración serverless cuando esté disponible;
- errores de dependencias;
- salud de jobs y colas;
- edad del último sync de costos;
- estado del pipeline de telemetría.

### 10.2 Métricas de negocio mínimas

Dependen del producto, pero suelen incluir:

- usuarios/tenants activos;
- operaciones iniciadas y completadas;
- tasa de conversión;
- pagos aprobados, pendientes y rechazados;
- documentos entregados;
- uso del trial o límites;
- cancelaciones y reembolsos;
- costos por producto o periodo;
- contribución parcial claramente etiquetada.

No incluir pacientes, mensajes completos, audio, prompts ni contenido libre.

### 10.3 Alertas iniciales

Crear alertas para:

- error nuevo de producción;
- aumento anormal del error rate;
- p95 por encima del objetivo;
- timeout de un proveedor;
- webhook fallido;
- cola o job en dead letter;
- costo real no sincronizado durante el umbral definido;
- consumo de tokens/unidades anormal;
- telemetría desactivada o sin señal;
- evento que rompe la política de sanitización.

Los umbrales deben basarse en baseline y SLO del proyecto. No copiar números
de DentoBot sin medir el nuevo sistema.

### 10.4 Estado de sincronización

Mostrar de forma explícita:

```text
actualizado  → último sync dentro del umbral
atrasado     → no hay sync reciente, el último dato puede ser viejo
fallido      → el último intento tuvo error
no disponible → el proveedor no entrega ese dato
```

No transformar un error o ausencia de datos en cero.

---

## 11. Dashboard del proyecto y dashboard de portafolio

### 11.1 Dashboard del proyecto

Cada aplicación mantiene su propio dashboard con:

- errores y releases;
- latencia y disponibilidad;
- operaciones de IA;
- tokens/unidades;
- costos reales y edad del sync;
- pagos y webhooks;
- jobs y dependencias;
- uso por tenant agregado;
- estado de la observabilidad.

### 11.2 Dashboard central opcional

El dashboard de portafolio puede consolidar solo datos agregados:

- proyecto;
- ambiente;
- versión/SHA;
- estado `healthy`, `degraded` o `failed`;
- última señal;
- error rate y latencia agregadas;
- costo global por proyecto cuando exista fuente real;
- enlaces a dashboards individuales.

El dashboard central no debe:

- consultar directamente las bases de los productos;
- recibir `service_role`, database credentials o claves de proveedores;
- mostrar prompts, respuestas, clientes, audios o registros completos;
- decidir autorización de usuarios del SaaS;
- ejecutar SQL arbitrario;
- ejecutar herramientas de agentes.

### 11.3 Señal de salud al dashboard central

Si se necesita un dashboard central, cada proyecto puede publicar una señal
sanitizada mediante:

- endpoint autenticado server-to-server;
- push de métricas a un colector;
- export de métricas;
- job periódico que envía un resumen.

El payload debe limitarse a estado, timestamp, release, métricas agregadas y
códigos técnicos. Debe tener firma, idempotencia, rate limit y retención
definida.

---

## 12. Guía paso a paso de implementación

### Paso 1 — Inventario del proyecto

Documentar:

- repositorio y rama de producción;
- runtimes y frameworks;
- servicios, funciones, workers y jobs;
- entradas externas;
- proveedores de IA, pagos, storage y correo;
- tenants y modelo de autorización;
- bases de datos y almacenes;
- dashboards actuales;
- regiones y ambientes;
- fuentes actuales de costos y uso.

**Criterio de salida:** el equipo sabe qué componentes existen y qué datos
procesan, sin modificar código.

### Paso 2 — Mapa de datos

Para cada entrada y salida:

1. listar campos;
2. clasificarlos por sensibilidad;
3. indicar dónde se almacenan;
4. indicar qué proveedor los recibe;
5. definir si deben aparecer en observabilidad;
6. escribir la allowlist final;
7. definir retención y quién puede acceder.

**Criterio de salida:** ningún campo sensible queda “implícitamente permitido”.

### Paso 3 — Elegir proveedores y límites

Elegir, por separado:

- proveedor de errores;
- proveedor de trazas;
- proveedor de métricas;
- fuente de costo real;
- almacenamiento interno opcional;
- dashboard del proyecto;
- dashboard central opcional.

Para cada uno documentar región, retención, accesos, cuota, costo y plan de
salida. Si no existe un proveedor adecuado, empezar con logs sanitizados del
runtime y un no-op para las señales no esenciales.

### Paso 4 — Crear proyectos y ambientes en los proveedores

Crear proyectos separados para producción y no producción cuando sea viable.
Nombrar cada proyecto con:

```text
<producto>-<proveedor>-<ambiente>
```

Configurar región y retención. Restringir miembros y roles. No usar la cuenta
personal de un desarrollador como único administrador de producción.

### Paso 5 — Preparar secretos

Crear primero las variables vacías en `.env.example`. Luego, en el gestor de
secretos de cada ambiente:

1. crear la clave del proveedor de errores;
2. crear la clave pública/secreta del proveedor de trazas;
3. crear el secreto HMAC de correlación;
4. crear la credencial de la API de costos;
5. crear credenciales del almacén interno si son necesarias;
6. guardar tokens de CI en el gestor de CI, no en runtime;
7. verificar nombres sin revelar valores;
8. registrar fecha y responsable de rotación.

**Criterio de salida:** las claves están configuradas sin aparecer en Git,
frontend, logs o respuestas.

### Paso 6 — Implementar el módulo común

Implementar, en este orden:

1. tipos de contexto y eventos;
2. generación de correlación;
3. sanitización allowlist;
4. pseudonimización HMAC;
5. validación de rangos y tamaño;
6. timeout y cancelación;
7. no-op cuando está desactivado;
8. reporter de errores;
9. reporter de trazas;
10. reporter de métricas/costos.

El módulo no debe importar código de negocio ni acceder directamente a una
tabla específica del producto.

### Paso 7 — Instrumentar los límites de entrada

En cada HTTP handler, webhook, mensaje o job:

1. crear/validar la correlación;
2. resolver autorización y tenant;
3. iniciar un span seguro;
4. medir inicio y fin;
5. capturar resultado o código de error;
6. cerrar el span en éxito, error, timeout y cancelación;
7. no registrar body, headers completos ni secretos.

### Paso 8 — Instrumentar IA y herramientas

Para cada llamada:

1. identificar operación y etapa;
2. iniciar span con contexto padre;
3. ejecutar el proveedor;
4. leer request ID y tokens reportados;
5. mapear estado a código técnico;
6. cerrar span con duración;
7. persistir uso operativo en la fuente interna si corresponde;
8. capturar error sanitizado una sola vez;
9. evitar prompts, completions, audio y argumentos completos.

### Paso 9 — Integrar costos reales

1. confirmar que el proveedor tiene API/export de costos;
2. crear un worker, job o función backend para consultarla;
3. implementar paginación y cursor;
4. validar moneda, periodo y alcance;
5. guardar importe, fecha de consulta y estado;
6. registrar el ID de la solicitud si es seguro;
7. marcar datos viejos como `stale`;
8. no poner cero ante un error;
9. no calcular costo real con una tarifa local sin etiqueta;
10. probar respuesta vacía, paginada, duplicada y fallida.

### Paso 10 — Probar localmente y en preview

Ejecutar:

- pruebas de sanitización;
- pruebas del no-op;
- timeout del reporter;
- error sintético;
- traza sintética de éxito;
- traza sintética de error;
- propagación de correlación;
- fuente de costos simulada;
- pruebas cross-tenant;
- pruebas de tamaño máximo;
- pruebas de duplicados y reintentos;
- análisis estático y formato del proyecto.

No usar datos reales para la primera validación.

### Paso 11 — Desplegar con observabilidad desactivada

Desplegar primero el código con reporters desactivados o en modo no-op. Verificar
que el flujo funcional no cambió. Registrar SHA y versiones.

### Paso 12 — Activar errores

1. configurar credenciales del proveedor de errores;
2. activar captura sanitizada;
3. generar un error sintético controlado;
4. confirmar que aparece en el proyecto correcto;
5. confirmar que no contiene PII ni contenido de usuario;
6. comprobar que la operación principal sigue estable.

### Paso 13 — Activar trazas de IA

1. activar con muestreo de 100 % durante el piloto;
2. ejecutar una operación de éxito sintética;
3. ejecutar una operación de error sintética;
4. verificar modelo, operación, latencia, estado y tokens;
5. verificar ausencia de prompt, respuesta, audio y PII;
6. comparar tokens con la fuente interna;
7. reducir muestreo si el volumen lo exige.

### Paso 14 — Activar costos y dashboard

1. ejecutar sync manual;
2. comprobar el periodo y la moneda;
3. comprobar el importe real del proveedor;
4. simular timeout y error;
5. verificar estado `stale`/`failed`;
6. abrir el dashboard con un rol autorizado;
7. confirmar que el navegador no recibe credenciales privadas;
8. validar aislamiento por proyecto y tenant.

### Paso 15 — Smoke completo del producto

Ejecutar el flujo crítico realista del proyecto con datos simulados:

```text
entrada → autenticación → negocio → IA/proveedor → persistencia
        → métrica de uso → entrega al usuario → dashboard
```

Si hay pagos, archivos, agentes o webhooks, incluirlos en un escenario
controlado. No crear cargos, documentos o acciones irreversibles sin la
autorización correspondiente.

### Paso 16 — Documentar y cerrar el release

Registrar:

- SHA y versión desplegada;
- ambientes y proveedores;
- secretos configurados por nombre, nunca por valor;
- pruebas ejecutadas;
- evidencia de error y traza;
- verificación de privacidad;
- estado del costo real;
- límites conocidos;
- rollback;
- responsable y fecha de revisión.

---

## 13. Pruebas y criterios de aceptación

### 13.1 Pruebas unitarias

- allowlist elimina campos no permitidos;
- PII y secretos no sobreviven a la sanitización;
- códigos y estados se normalizan;
- valores numéricos tienen rangos válidos;
- referencias pseudonimizadas son estables;
- correlaciones inválidas se reemplazan;
- límite de tamaño se respeta;
- `ENABLED=false` funciona como no-op.

### 13.2 Pruebas de contrato

- payload de error válido para el proveedor;
- payload de traza válido;
- headers de autenticación correctos;
- paginación de costos correcta;
- campos opcionales no rompen el reporter;
- respuesta de proveedor con error no bloquea el negocio.

### 13.3 Pruebas de integración

- Sentry o proveedor de errores recibe un error sintético;
- Langfuse/OTel o proveedor de trazas recibe una generación sintética;
- el evento está en el proyecto y ambiente correctos;
- no existe contenido sensible;
- el costo sincronizado coincide con la fuente real;
- tokens coinciden con la fuente operativa;
- la correlación atraviesa las etapas.

### 13.4 Pruebas de resiliencia

- proveedor de telemetría caído;
- timeout de telemetría;
- respuesta 429/5xx;
- DNS o red no disponible;
- payload demasiado grande;
- credencial ausente o inválida;
- reintento del mismo evento;
- reinicio de proceso o ejecución serverless corta.

### 13.5 Pruebas de seguridad

- tenant A no puede observar datos de tenant B;
- el frontend no recibe secretos;
- los logs no contienen credenciales;
- un usuario no autorizado no accede al dashboard;
- un proveedor no recibe cuerpos completos;
- no se envían datos al proyecto equivocado por ambiente;
- rotar una clave invalida la credencial anterior cuando corresponda.

### 13.6 Criterio de aceptación global

La integración está lista cuando:

- el flujo principal funciona con observabilidad desactivada;
- los errores sintéticos aparecen de forma sanitizada;
- las trazas aparecen sin contenido sensible;
- los tokens se conservan sin inventar costos;
- el costo real tiene una fuente oficial o se marca como no disponible;
- los fallos de proveedores no bloquean el negocio;
- la correlación funciona entre servicios y jobs;
- el tenant isolation pasa las pruebas negativas;
- el release, SHA y rollback están documentados;
- el dashboard muestra la antigüedad y calidad de sus datos.

---

## 14. Despliegue, rollback y operación

### 14.1 Secuencia de release

Cada release debe seguir:

1. rama aislada desde la versión validada;
2. inventario del worktree;
3. cambio acotado;
4. revisión de diff;
5. pruebas unitarias, contrato e integración;
6. revisión de sanitización;
7. despliegue a preview/staging;
8. error y traza sintéticos;
9. despliegue a producción con reporters controlados;
10. verificación de versión/SHA;
11. smoke del flujo crítico;
12. actualización de release manifest;
13. activación completa o rollback.

### 14.2 Rollback

Ante una regresión:

1. desactivar el proveedor afectado por configuración;
2. mantener el negocio y los logs mínimos funcionando;
3. detener solo el sync o reporter defectuoso;
4. conservar pagos, uso y eventos de negocio;
5. volver al último release validado si el código afecta el flujo;
6. repetir pruebas y smoke;
7. abrir una corrección nueva, no editar historia ya desplegada.

No borrar datos de negocio para “limpiar” una integración de observabilidad.

### 14.3 Retención y acceso

Definir por cada proveedor:

- retención de errores;
- retención de trazas;
- retención de métricas;
- acceso de desarrollo, soporte y producción;
- región y transferencia internacional;
- proceso de exportación y eliminación;
- responsable de revisión.

La retención mínima necesaria es preferible. Aumentar la retención requiere
una justificación de operación, soporte o cumplimiento.

### 14.4 Rotación de secretos

Al rotar una credencial:

1. crear la nueva credencial;
2. configurar y validar en no producción;
3. habilitarla en producción;
4. verificar eventos;
5. revocar la anterior;
6. registrar la fecha y el responsable;
7. documentar si cambia la correlación histórica.

---

## 15. Costos y dimensionamiento

El costo de observabilidad depende de:

- número de eventos;
- tamaño del payload;
- retención;
- sampling;
- número de ambientes;
- consultas del dashboard;
- llamadas a APIs de costos;
- almacenamiento interno opcional;
- alertas y miembros del proveedor.

Controlar el costo mediante:

- allowlist estricta;
- límite de bytes;
- sampling configurable;
- deduplicación de errores;
- reducción de cardinalidad;
- retención diferenciada;
- sync de costos con frecuencia razonable;
- no almacenar prompts/respuestas;
- no enviar spans inútiles de bajo valor.

No optimizar prematuramente con microservicios, colas o colectores propios. La
primera versión debe ser pequeña y medible.

### 15.1 Señales para escalar la arquitectura

Considerar un colector o pipeline dedicado si:

- el runtime no puede enviar telemetría sin afectar la latencia;
- hay varios productos y se necesita un esquema central;
- el volumen supera las cuotas del reporter directo;
- se requiere routing, sampling o redacción central;
- hay requisitos de residencia o retención propios;
- se necesitan SLO y on-call formales.

La decisión debe quedar en un ADR separado.

---

## 16. Agentes y herramientas con efectos externos

Los agentes requieren controles adicionales porque una ejecución puede llamar a
varios proveedores y producir efectos irreversibles.

### 16.1 Estado mínimo de una ejecución

```text
created → running → waiting_approval → running
                  ↘ failed
                  ↘ cancelled
                  ↘ completed
                  ↘ dead_letter
```

La telemetría debe representar estados y transiciones, pero no autorizar por sí
misma la ejecución.

### 16.2 Registro seguro de herramientas

Registrar:

- nombre allowlisted de la herramienta;
- versión;
- estado;
- duración;
- timeout;
- reintentos;
- código de error;
- modo `dry_run` o `live`;
- aprobación requerida.

No registrar por defecto argumentos, resultados, headers, tokens o contenido
completo. Si una herramienta trabaja con secretos, su adaptador debe devolver
solo un código técnico o un resumen validado.

### 16.3 Límites del agente

Definir por proyecto:

- máximo de pasos;
- máximo de llamadas de modelo;
- máximo de herramientas;
- máximo de duración;
- máximo de costo o unidades;
- política de reintentos;
- herramientas permitidas por rol;
- acciones que requieren aprobación humana.

Registrar cuando se alcanza un límite.

---

## 17. Revisión, gobierno y ADR

Crear o actualizar un ADR cuando se cambie:

- proveedor o región;
- política de captura de prompts/respuestas;
- fuente de costo real;
- retención o permisos;
- esquema de correlación;
- base de datos de métricas;
- arquitectura de colector;
- sampling global;
- política de fallar abierto/cerrado;
- alcance del dashboard central.

Cada ADR debe documentar:

- restricciones del momento;
- alternativas evaluadas;
- decisión;
- consecuencias positivas y negativas;
- disparadores medibles de reevaluación.

### 17.1 Disparadores de reevaluación iniciales

Reevaluar la arquitectura si ocurre cualquiera de estas condiciones:

- la observabilidad añade más de 750 ms p95 o más del 1 % de fallos;
- el volumen supera 100.000 eventos/spans por día;
- el costo de observabilidad deja de ser marginal frente al producto;
- se necesita contenido para resolver incidentes y la política actual lo prohíbe;
- una auditoría detecta PII, secretos o datos cross-tenant;
- cambia la región, retención o regulación aplicable;
- no se puede verificar el costo real del proveedor;
- el sistema incorpora acciones financieras, médicas o irreversibles;
- el producto deja de ser piloto y requiere on-call 24/7, SLO y DR formal.

Los números son valores iniciales de referencia. Cada proyecto debe sustituirlos
por objetivos medidos y documentados.

---

## 18. Ficha que debe completar cada proyecto

```yaml
project:
  name: ""
  repository: ""
  production_branch: ""
  owner: ""
  data_classification: ""

runtime:
  languages: []
  frameworks: []
  deployment_targets: []
  execution_modes: [] # serverless, edge, container, worker, browser

data:
  tenant_model: ""
  auth_provider: ""
  databases: []
  object_storage: []
  queues_or_jobs: []
  regulated_data: []
  retention_policy_url: ""

providers:
  error: ""
  traces: ""
  metrics: ""
  ai: []
  cost_sources: []
  payments: []

observability:
  correlation_field: ""
  tenant_reference_method: ""
  sanitization_module: ""
  default_timeout_ms: 750
  max_event_bytes: 65536
  sample_rate_production: 1
  sample_rate_non_production: 1
  fail_open: true

operations:
  project_dashboard_url: ""
  portfolio_dashboard_url: ""
  on_call_owner: ""
  alert_channels: []
  last_cost_sync: ""
  last_smoke: ""
  release_manifest_url: ""
```

### 18.1 Checklist de adopción

- [ ] Ficha del proyecto completada.
- [ ] Inventario de servicios, runtimes y dependencias terminado.
- [ ] Mapa de datos revisado por el responsable de seguridad.
- [ ] Allowlist y denylist aprobadas.
- [ ] ADR creado.
- [ ] Proveedores y ambientes creados.
- [ ] Secretos configurados en el gestor correcto.
- [ ] Módulo común implementado como no-op y fail-open.
- [ ] Correlación y pseudonimización probadas.
- [ ] Errores sanitizados visibles.
- [ ] Trazas de IA visibles sin contenido.
- [ ] Fuente de costo real conectada o declarada no disponible.
- [ ] Tokens/unidades comparados con la fuente operativa.
- [ ] Pruebas de timeout, cuota, duplicado y proveedor caído.
- [ ] Pruebas cross-tenant.
- [ ] Error sintético controlado.
- [ ] Traza sintética de éxito y error.
- [ ] Smoke completo del producto.
- [ ] SHA, versión y rollback documentados.
- [ ] Retención, permisos, alertas y rotación revisados.
- [ ] Dashboard del proyecto actualizado.
- [ ] Dashboard central agregado solo si existe necesidad real.

---

## 19. Perfil de referencia: DentoBot

Este perfil muestra cómo se adapta la guía sin convertir sus decisiones en
requisitos universales:

- errores: Sentry con captura manual y sanitizada;
- trazas de IA: Langfuse Cloud mediante OTLP/HTTP;
- fuente de costo real: OpenAI Costs API;
- tokens operativos: persistencia interna por tenant;
- runtime: funciones serverless/edge;
- base de datos: adaptador de la persistencia existente;
- reporter: fail-open con timeout corto;
- correlación: referencia pseudonimizada;
- contenido prohibido: prompts, respuestas, audio, pacientes y texto clínico
  libre;
- dashboard: fuente de costos y salud, sin exponer secretos.

Al aplicar esta guía a otro proyecto, sustituir explícitamente estas decisiones
por las del nuevo producto. En particular, no asumir:

- una base de datos concreta;
- un proveedor de IA;
- un esquema de tenant;
- un proveedor de pagos;
- un runtime edge;
- Sentry o Langfuse;
- los nombres de variables de DentoBot.

---

## 20. Cierre

Una buena implementación de observabilidad no consiste en enviar más datos,
sino en enviar los datos correctos, al lugar correcto, con la retención y el
acceso correctos. El sistema debe seguir siendo operable cuando un proveedor
de telemetría falla, y los dashboards deben distinguir con honestidad entre
uso observado, estimación y costo real.

La guía queda completa cuando otro proyecto puede seguirla paso a paso,
reemplazar sus adaptadores de proveedor y de base de datos, ejecutar las mismas
pruebas de seguridad y resiliencia, y obtener evidencia comparable sin copiar
secretos ni decisiones específicas de DentoBot.
