# Guía Arquitectónica: Implementación de Mercado Pago Manual para Agentes IA

- **Versión:** 1.1
- **Fecha:** 2026-09-19
- **Estado:** consolidación técnica para revisión e implementación controlada
- **Audiencia:** agentes autónomos de desarrollo, arquitectos, revisores de seguridad y responsables de operaciones SaaS/AaaS.
- **Alcance:** pagos únicos iniciados mediante Checkout Pro, una preferencia creada por API y su URL de checkout, o un flujo manual de link de pago.
- **Fuera de alcance:** `/preapproval`, suscripciones recurrentes, cobros automáticos, tokenización de tarjetas, almacenamiento de tarjeta, CVV y la implementación de un proveedor concreto en un lenguaje concreto.

> **Regla central:** un retorno del navegador, una pantalla de éxito o un mensaje del comprador nunca conceden acceso. El acceso se concede únicamente después de que el backend valide una notificación autenticada, consulte el pago real en Mercado Pago y aplique una operación idempotente contra la intención interna correcta.

## Cómo debe leer esta guía un agente autónomo

El agente debe tratar cada condición como una puerta de seguridad:

```text
IF la evidencia es suficiente
  THEN continuar al siguiente estado
ELSE
  no conceder acceso
  conservar trazabilidad
  marcar el caso para reintento o revisión
```

El agente debe detenerse y pedir una decisión humana cuando el cambio afecte precios, política de reembolsos, identidad del tenant, credenciales, cumplimiento normativo o interpretación de un estado que el proveedor no documente con claridad.

## 1. Arquitectura del Flujo de Pago Manual

### 1.1. Elegir correctamente la modalidad

En un SaaS/AaaS hay tres situaciones que suelen llamarse indistintamente “link de pago”. No son equivalentes:

| Modalidad | Cómo se genera | ¿Permite vinculación automática? | Uso recomendado |
|---|---|---:|---|
| Checkout Pro mediante preferencia creada por el backend | El backend crea una preferencia y entrega `init_point` o el identificador de preferencia | Sí, mediante `external_reference`, `notification_url` y Webhooks | Flujo principal de un SaaS/AaaS |
| Checkout Pro mediante el flujo moderno del proveedor | El backend crea la orden/checkout según la API vigente | Sí, si se configuran las notificaciones y correlación correspondientes | Integraciones nuevas, después de verificar la API actual |
| Link generado manualmente desde el panel de Mercado Pago | El vendedor copia un enlace creado fuera del backend | No debe asumirse. La documentación de Mercado Pago indica que no se pueden configurar notificaciones para links generados desde su Panel | Cobro manual, conciliación humana o casos sin activación automática |

La URL `init_point` que devuelve una preferencia creada por el backend sí puede funcionar como “link de pago”, pero no debe confundirse con un link estático creado desde el panel del vendedor. Para un SaaS que activa créditos o acceso, el agente debe preferir el primer caso.

Mercado Pago documenta actualmente el flujo de Checkout Pro basado en Orders como recomendado para integraciones nuevas y mantiene Preferences API como flujo clásico soportado. Si el proyecto ya usa Preferences API, el agente no debe iniciar una migración durante una corrección aislada: debe registrar la decisión, verificar compatibilidad y planificar la migración como trabajo separado.

### 1.2. Componentes lógicos

La arquitectura mínima está compuesta por:

1. **Cliente o Mini App:** muestra los planes y solicita iniciar el pago. Nunca decide el precio final.
2. **Backend de checkout:** autentica al tenant, resuelve el plan server-side, crea la intención interna y llama a Mercado Pago.
3. **Mercado Pago:** presenta el checkout, procesa el pago y envía notificaciones.
4. **Endpoint de retorno:** muestra el resultado de la experiencia de usuario. Es informativo, no es autoridad financiera.
5. **Receptor de Webhooks:** valida la firma, registra el evento y dispara la conciliación.
6. **Cliente API de Mercado Pago:** consulta el pago real con el Access Token privado del vendedor.
7. **Base de datos:** conserva intenciones, intentos, eventos, pagos, concesiones y reembolsos.
8. **Motor de acceso:** convierte una concesión aprobada en créditos, días o capacidad de uso.
9. **Reconciliador:** encuentra eventos perdidos, pendientes antiguos o estados ambiguos sin depender del navegador.
10. **Operación humana:** resuelve únicamente excepciones que el sistema no puede atribuir con seguridad.

En DentoBot, la cuenta comercial que cobra es única y pertenece al producto.
Los dentistas y centros son tenants del SaaS, no vendedores independientes de
Mercado Pago. El flujo vigente usa la cuenta comercial de DentoBot, la moneda
PEN y Checkout Pro mediante Preferences API. No se debe diseñar OAuth por
tenant, Split Payments ni una cuenta Mercado Pago por dentista salvo que un ADR
futuro cambie explícitamente el modelo comercial.

### 1.3. Invariantes que el agente debe preservar

Antes de editar código, el agente debe convertir estas reglas en pruebas:

- El monto, la moneda, la duración y el producto se resuelven en el servidor.
- El cliente envía como máximo un identificador de plan/oferta y los datos de autenticación permitidos.
- Una intención interna pertenece a un solo tenant, una oferta versionada y una operación comercial.
- Un pago externo aprobado solo puede crear una concesión una vez.
- `body.id` de una notificación y `data.id` del recurso de pago son identificadores distintos.
- La clave de evento incluye proveedor, ambiente, aplicación, tópico y el identificador estable del evento.
- Si el proveedor no entrega un identificador estable, el evento no se considera automáticamente deduplicable: se conserva para reconciliación o revisión.
- Una concesión nunca se identifica únicamente por el correo o el nombre del comprador.
- Una redirección `success` no activa acceso.
- `pending`, `in_process`, `authorized` sin captura, `rejected`, `cancelled`, mediación y estados desconocidos no activan automáticamente el acceso.
- Una notificación atrasada `pending` o `in_process` nunca degrada un pago ya aplicado; reembolsos y contracargos siguen un flujo de reversión separado.
- El pago, la concesión, la actualización de acceso y el estado `processed` de la Inbox se confirman en la misma transacción.
- Un reembolso, contracargo o alerta de fraude puede cambiar la vigencia de una concesión existente, pero no debe afectar compras no relacionadas.
- Los secretos permanecen en el backend o gestor de secretos.
- El ambiente de pruebas y el productivo tienen credenciales, URLs, aplicaciones y datos separados.

### 1.4. Flujo secuencial recomendado

#### Paso 0 — Preflight del agente

1. Identificar el ambiente: `test` o `production`.
2. Cargar únicamente el Access Token y el secreto de Webhooks correspondientes a ese ambiente.
3. Confirmar que la cuenta vendedora, el país, la moneda y la aplicación de Mercado Pago son los esperados.
4. Leer el esquema actual de la base de datos antes de crear tablas o RPC.
5. Confirmar que no existe otra integración procesando el mismo pago.
6. Si falta el webhook firmado o la política de reembolsos no está definida, detener la implementación automática.

#### Paso 1 — Autenticar al tenant y resolver la oferta

```text
INPUT: authenticated_tenant, offer_code, client_request_id?

IF authenticated_tenant no está verificado
  THEN rechazar sin crear preferencia

IF offer_code no existe, está inactivo o no es vendible en el ambiente
  THEN rechazar sin llamar a Mercado Pago

ELSE
  cargar amount_minor, currency, duration/credits y offer_version desde el servidor
  crear una intención interna con snapshot inmutable de esos valores
```

El snapshot es obligatorio. Si el precio cambia mientras el comprador tiene abierta la pantalla, la intención conserva el importe que fue autorizado cuando se creó.

#### Paso 2 — Crear la intención interna antes de llamar al proveedor

La transacción interna debe registrar, como mínimo:

- `intent_id` aleatorio y único;
- `tenant_id` autenticado;
- `offer_code` y `offer_version`;
- `expected_amount_minor` y `currency_code`;
- duración o cantidad de créditos;
- ambiente y aplicación de Mercado Pago;
- estado inicial `created`;
- `business_idempotency_key`;
- fecha de expiración interna, si existe;
- actor/canal que inició la operación.

No se debe crear una preferencia externa antes de tener un registro interno que pueda recibirla.

#### Paso 3 — Crear la preferencia o checkout en el backend

El backend llama a Mercado Pago por HTTPS con el Access Token privado. El cuerpo debe contener los ítems y valores definidos por el servidor, además de:

- `currency_id` correcto;
- `external_reference` correlacionable;
- `metadata` no sensible, si el endpoint elegido lo admite;
- `notification_url` o configuración equivalente de Webhooks;
- `back_urls` para `success`, `pending` y `failure`;
- una expiración explícita cuando el negocio necesite evitar links indefinidos;
- la configuración de medios de pago aprobada por el negocio.

Después de una respuesta exitosa, guardar `preference_id`, URL de checkout, fechas externas y la solicitud/respuesta redacted. Nunca guardar Access Tokens, secretos, número de tarjeta o CVV en esos logs.

#### Paso 4 — Resolver los timeouts ambiguos

```text
IF la solicitud de creación devuelve respuesta inequívoca de error
  THEN marcar create_failed y permitir un retry seguro

IF la conexión expira después de enviar la solicitud
  THEN NO crear otra preferencia inmediatamente
       buscar/reconciliar por business_idempotency_key o external_reference
       solo crear otra si se demuestra que no existe una preferencia equivalente

IF la respuesta contiene preference_id
  THEN guardar la asociación y devolver la URL de checkout
```

La idempotencia propia del SaaS y la idempotencia que ofrezca la API del proveedor son capas distintas. No se debe reutilizar ciegamente una clave de una compra anterior.

#### Paso 5 — Redirigir al comprador

El frontend abre la URL recibida. El comprador puede pagar, abandonar, volver atrás, cerrar la ventana o completar el pago desde otro dispositivo.

El frontend debe mostrar estados como “esperando confirmación” o “pago recibido en revisión”, pero no debe cambiar por sí mismo el estado comercial.

#### Paso 6 — Procesar el retorno

Mercado Pago puede redirigir a `success`, `pending` o `failure` con parámetros útiles como `payment_id`, `status`, `external_reference` y `merchant_order_id`. El agente debe tratarlos como datos no confiables:

```text
IF llega un retorno
  THEN localizar la intención propia mediante una referencia validada
       mostrar un estado consultado desde el backend
       nunca activar acceso solo por status=approved en la URL
```

Si todavía no existe una notificación verificada, el backend puede consultar el pago por su ID, pero esa consulta debe aplicar exactamente las mismas validaciones comerciales que el webhook. El retorno es una ayuda de UX y recuperación, no un sustituto del webhook.

#### Paso 7 — Recibir y confirmar el Webhook

El receptor debe ser público por HTTPS, pequeño, observable y tolerante a reintentos.

Flujo recomendado:

```text
1. Recibir headers, query string y cuerpo sin alterar.
2. Validar tamaño y formato básicos.
3. Validar x-signature y x-request-id.
4. Validar timestamp de firma dentro de la ventana permitida.
5. Registrar el sobre recibido en una inbox con clave única.
6. Responder 200/201 solamente si la recepción quedó persistida.
7. Consultar el recurso completo en la API de Mercado Pago.
8. Conciliar la intención, el pago y el tenant.
9. Aplicar el resultado en una transacción idempotente.
10. Registrar el estado final y las métricas redacted.
```

Si falla la persistencia de la inbox o la aplicación necesita que el proveedor reintente, devolver una respuesta no exitosa de forma controlada. Si ya se persistió el evento, el retry debe ser contestado sin repetir efectos.

El webhook debe confirmar rápidamente la recepción. Mercado Pago documenta un tiempo de espera de 22 segundos y reintentos cuando no recibe `200 OK` o `201 CREATED`; el agente no debe ejecutar tareas lentas o irreversibles antes de haber establecido una estrategia de ack durable.

#### Paso 8 — Consultar el pago real

Para un evento `payment`, obtener el recurso completo mediante el endpoint autenticado del proveedor, por ejemplo `GET /v1/payments/{payment_id}` en el flujo clásico de Checkout Pro. El payload de la notificación es una señal para localizar el recurso, no la fuente completa de verdad.

Validar como conjunto:

- `payment_id` existe y pertenece a la cuenta vendedora;
- `external_reference` coincide exactamente con la intención interna;
- el `collector_id`/cuenta receptora es el esperado;
- el ambiente (`live_mode` o equivalente), aplicación y site son coherentes;
- el estado y `status_detail` son compatibles con la política;
- el monto verificado coincide con `expected_amount_minor`;
- la moneda coincide exactamente;
- el pago no fue aplicado antes;
- el pago no pertenece a otra intención o tenant;
- las fechas y expiración son razonables.

Un `approved` con monto distinto, moneda distinta, referencia incorrecta o vendedor distinto es una discrepancia, no un pago válido para el SaaS.

#### Paso 9 — Aplicar el pago y conceder acceso

La aplicación debe ocurrir en una transacción con restricciones únicas y bloqueo de la intención o concesión:

```text
BEGIN

IF scoped_provider_event_key ya está processed
  THEN registrar duplicate_event y terminar sin efectos

IF provider_payment_id ya tiene una concesión aplicada
  THEN registrar duplicate_payment y terminar sin extender acceso

IF payment no está aprobado según la política
  THEN guardar el intento y dejar la intención en estado no_aprobado
       sin degradar una intención ya aplicada

IF referencia, tenant, monto, moneda o vendedor no coinciden
  THEN guardar discrepancy/review_manual
       no conceder acceso

IF la intención ya tiene una concesión aplicada
   AND el payment_id aprobado es diferente
  THEN registrar second_approved_payment/review_manual
       no crear un segundo grant automáticamente

ELSE
  insertar pago comercial una sola vez
  insertar grant/ledger vinculado al payment_id
  actualizar el acceso agregado de forma atómica
  marcar la intención como applied

COMMIT
```

El estado del acceso debe derivarse de concesiones registradas, no de un `UPDATE` que simplemente sume días cada vez que llega un webhook.

#### Paso 10 — Conciliar estados posteriores

El agente debe conservar el historial completo de transiciones. Un pago puede pasar de pendiente a aprobado, o de aprobado a reembolsado/contracargo.

- `pending`, `in_process`, `waiting_payment` o equivalente: registrar y esperar; no conceder acceso salvo una política explícita de crédito provisional con riesgo aceptado.
- `approved`/`accredited`: verificar todo y aplicar una concesión una vez.
- Un evento atrasado `pending`, `in_process` o `rejected` no puede degradar una intención o concesión ya aplicada.
- `rejected`: registrar el intento; no cerrar una intención de forma irreversible si el producto permite otro intento legítimo.
- `cancelled` o expirado: cerrar el intento no aprobado; no conceder acceso.
- `in_mediation`, `charged_back`, `claim` o estado ambiguo: conservar acceso actual hasta una política final atribuible o pasar a revisión; no inventar una resolución.
- `refunded`: revocar solo la concesión vinculada cuando el reembolso total y la cadena de trazabilidad estén confirmados.
- `partially_refunded`: registrar el importe reembolsado y revisar la política; no revocar automáticamente todo el acceso.

#### Paso 11 — Reconciliación periódica

Un proceso de reconciliación debe buscar:

- intenciones `preference_created` demasiado antiguas sin pago final;
- pagos notificados pero no aplicados;
- eventos con error transitorio;
- pagos aprobados sin concesión;
- concesiones sin pago verificable;
- reembolsos y contracargos sin resolución interna;
- divergencias entre la base de datos y los reportes del proveedor.

La reconciliación debe usar ventanas, cursores y límites. Nunca debe recorrer “todo” en cada ejecución ni crear acceso porque encontró una coincidencia aproximada.

### 1.5. Política específica para AaaS

El producto puede conceder:

- días de acceso;
- créditos de operaciones;
- ejecuciones de automatización;
- límites de uso;
- capacidad de almacenamiento u otra unidad medible.

La concesión debe ser un registro independiente:

```text
grant_id
tenant_id
payment_id
offer_version
units_granted
units_remaining / expires_at
status
source = provider_payment
created_at
revoked_at?
```

La operación consumidora resta unidades de forma atómica. El webhook no debe mezclar “pago recibido” con “uso consumido”. Esto permite reembolsar o revisar una concesión sin alterar operaciones ya consumidas ni compras posteriores.

## 2. Estructura de Datos y Metadatos Clave

### 2.1. Entidades mínimas

El agente debe verificar si ya existen equivalentes antes de crear tablas nuevas. Los nombres son conceptuales y no obligan a una tecnología concreta.

| Entidad | Propósito | Claves y restricciones mínimas |
|---|---|---|
| `tenant` | Cuenta que recibe el servicio | `tenant_id` único; estado de acceso separado del rol |
| `offer` | Plan o producto vendible | `offer_code`, versión, importe, moneda, unidades/días, vigencia |
| `payment_intent` | Intención propia antes de Mercado Pago | `intent_id`, `tenant_id`, snapshot comercial, estado, idempotency key |
| `payment_attempt` | Cada intento externo | `provider_payment_id` único cuando exista; estado bruto y normalizado |
| `provider_event_inbox` | Sobre recibido de Webhook | clave única por proveedor, ambiente, aplicación y `provider_event_id`; `resource_id`, estado, lease, intentos y próximo reintento |
| `payment` | Pago comercial validado | vínculo a `payment_intent`, payment ID único por proveedor/ambiente, importe/moneda verificados |
| `entitlement_grant` | Concesión de acceso/créditos | único por pago aplicado y, por defecto, una sola concesión aplicada por intención |
| `refund_or_dispute` | Reembolsos, reclamos y contracargos | proveedor, payment ID, importe, estado, evidencia, revisión |
| `reconciliation_case` | Excepciones y discrepancias | razón, responsable, evidencia y resolución |

Restricciones recomendadas para evitar doble concesión:

- `payment` debe ser único por proveedor, ambiente y `provider_payment_id`;
- `entitlement_grant` debe ser único por `payment_id` aplicado;
- por defecto, una `payment_intent` solo puede tener una concesión aplicada.
  Si el producto permite varios pagos aprobados para una misma intención, esa
  excepción debe documentarse y tener una regla explícita de acumulación;
- la aplicación de la concesión debe bloquear o actualizar atómicamente la
  intención para que dos `payment_id` aprobados distintos no creen dos grants.

Todas las entidades comerciales deben incluir un ambiente o estar físicamente separadas entre pruebas y producción. Nunca se debe permitir que un ID de prueba encuentre una intención productiva.

### 2.2. `external_reference`: qué es y qué no es

`external_reference` es el vínculo que el backend envía al proveedor para relacionar la preferencia/orden con su sistema. Mercado Pago permite usarlo para sincronizar y buscar preferencias, pero no debe tratarse como una credencial ni como autorización.

Formato recomendado:

```text
v1.<opaque_intent_id>
```

Si el análisis operativo requiere defensa adicional:

```text
v1.<opaque_intent_id>.<tenant_hint>
```

Reglas:

- usar un identificador aleatorio o UUID que no contenga PII;
- mantenerlo corto, ASCII y dentro de los límites actuales del endpoint;
- guardar la cadena exacta enviada;
- hacerla única por intención y ambiente;
- no colocar correo, teléfono, nombre del paciente, token, precio como autoridad ni secreto;
- no aceptar que el cliente elija o modifique la referencia;
- volver a buscar la intención interna y comparar todos los campos, no solo la cadena;
- si falta o no coincide, pasar a `review_manual` y no conceder acceso.

Una referencia no hace que el pago sea “infalible” por sí misma. La vinculación fuerte se consigue combinando:

```text
tenant autenticado al iniciar
+ intent_id aleatorio creado por el servidor
+ external_reference exacta
+ payment_id consultado directamente
+ collector/application/environment verificados
+ monto y moneda verificados
+ transacción idempotente
```

### 2.3. `metadata`: datos útiles y límites

Cuando el endpoint elegido admita `metadata`, se puede enviar un objeto pequeño para facilitar diagnóstico y correlación. La API de preferencias documenta `metadata` en la representación del recurso, pero el agente debe comprobar los campos aceptados por la versión exacta de la API que use.

Metadatos permitidos, por ejemplo:

```json
{
  "schema_version": "1",
  "intent_id": "opaque-internal-id",
  "offer_code": "plan_basic",
  "offer_version": "2026-09-01",
  "channel": "web|telegram|manual",
  "environment": "test|production"
}
```

Metadatos prohibidos:

- Access Tokens, client secrets, secretos de Webhooks o claves HMAC;
- número de tarjeta, CVV, token de tarjeta o datos equivalentes;
- historias clínicas, nombres de pacientes, audios o texto clínico;
- información que, si se modifica o desaparece en Mercado Pago, sea necesaria para autorizar el acceso;
- montos usados como única fuente de verdad;
- datos de otro tenant.

La base de datos propia debe ser la fuente de verdad. `external_reference` y `metadata` son índices de correlación; no sustituyen la intención interna.

### 2.4. Snapshot económico

Guardar en la intención y en el pago verificado:

```json
{
  "amount_minor": 9900,
  "provider_amount_decimal": "99.00",
  "currency": "PEN",
  "currency_exponent": 2,
  "quantity": 1,
  "offer_code": "plan_basic",
  "offer_version": "2026-09-01",
  "units_granted": 30,
  "rounding_policy": "integer_minor_units"
}
```

`amount_minor` es una representación interna de DentoBot; no se debe enviar
automáticamente como entero a Mercado Pago. El adaptador debe convertirlo al
formato decimal del proveedor mediante aritmética entera o decimal exacta:

```text
format_subunits(amount_subunits, exponent):
  exigir entero de precisión arbitraria y mayor que cero
  divisor = 10 elevado a exponent
  integer_part = división_entera(amount_subunits, divisor)
  fractional_part = residuo(amount_subunits, divisor)
  return integer_part + "." + fractional_part_rellenado

9900 PEN → "99.00"
```

No debe utilizarse `float`, redondeo implícito ni notación científica. El
agente debe guardar el importe interno y el importe serializado que realmente
se envió, y comparar el pago recibido contra la política monetaria exacta.
Tampoco debe recalcular una oferta histórica usando la configuración actual.

### 2.5. Fechas y zonas horarias

- Guardar timestamps de auditoría en UTC.
- Guardar también las fechas originales del proveedor si se necesitan para evidencia.
- Convertir a la zona local únicamente para presentación y reglas explícitas de negocio.
- No calcular vencimientos con diferencias ambiguas de horas cuando el producto vende días calendario.
- Definir qué ocurre alrededor de medianoche, horario de verano del proveedor y retrasos de Webhooks.
- Registrar `created_at`, `date_approved`, `date_last_updated`, `received_at`, `processed_at` y `expires_at` cuando estén disponibles.

## 3. Protocolo de Gestión de Webhooks y Seguridad

### 3.1. IPN frente a Webhooks

| Característica | IPN | Webhooks |
|---|---|---|
| Estado documental | Mercado Pago indica que será descontinuado | Mecanismo recomendado para integraciones nuevas |
| Validación de origen | No permite validar origen mediante la clave secreta aunque pueda llegar `x-Signature` | Usa firma secreta HMAC en `x-signature` |
| Configuración | Puede existir una URL por cuenta o por objeto | Puede configurarse por aplicación, ambiente o durante la creación según producto |
| Recomendación para SaaS/AaaS | Migrar; no iniciar una integración nueva | Usar como canal principal |
| Recuperación | Depende de consulta posterior y reconciliación | Incluye dashboard de notificaciones y eventos consultables |

El agente debe elegir Webhooks para el pago manual. Si encuentra IPN en código existente:

```text
IF IPN es el único canal de producción
  THEN registrar deuda de migración y diseñar una transición

IF Webhooks e IPN llegan simultáneamente
  THEN enviarlos a una inbox común con source distinto
       deduplicar por proveedor, recurso y evento
       no aplicar dos veces

IF el proyecto no necesita mantener IPN
  THEN retirar su procesamiento después de verificar que Webhooks funciona
```

No se debe “arreglar” la diferencia cambiando el nombre del endpoint. Hay que confirmar qué tipo de notificación está configurado en el panel de Mercado Pago y qué cuerpo real está llegando.

### 3.2. Configuración de ambientes

Debe existir una separación explícita:

```text
TEST:
  credencial de prueba
  secreto de Webhooks de prueba
  URL de prueba
  base de datos o namespace de prueba
  productos/ofertas de prueba

PRODUCTION:
  credencial productiva
  secreto de Webhooks productivo
  URL productiva
  base de datos productiva
  precios/ofertas productivos
```

El agente debe comprobar la combinación completa, no solo una variable llamada `ENV`:

- `live_mode` o equivalente;
- `collector_id`;
- aplicación de Mercado Pago;
- URL del webhook;
- token usado para consultar el pago;
- base de datos destino.

Si una señal indica prueba y otra producción, no debe “elegir” una arbitrariamente: registrar la incoherencia y detener la activación.

### 3.3. Verificación de firma

Mercado Pago envía una firma en `x-signature` con componentes como `ts` y `v1`, además de `x-request-id` y un identificador del recurso en la notificación. El agente debe usar el SDK oficial o implementar exactamente el algoritmo de la documentación vigente.

Pseudoflujo conceptual:

```text
signature = header("x-signature")
request_id = header("x-request-id")
data_id = query("data.id") o campo equivalente documentado

IF falta signature, request_id o data_id
  THEN rechazar y registrar signature_missing

extraer ts y v1 desde signature

IF abs(now_epoch - ts) > allowed_skew
  THEN rechazar y registrar signature_expired

manifest = formato exacto indicado por Mercado Pago para:
           data_id + request_id + ts
expected = HMAC_SHA256(webhook_secret, manifest)

IF comparación constante(expected, v1) falla
  THEN rechazar con 401/4xx
ELSE
  continuar con validación comercial
```

Reglas adicionales:

- verificar el cuerpo/query antes de normalizarlo o reserializarlo;
- no comparar firmas con `==` si el lenguaje permite comparación constante;
- no registrar la firma completa ni el secreto;
- aceptar una clave anterior solo durante una rotación controlada y con fecha de retiro;
- probar firma válida, firma alterada, timestamp antiguo, request ID cambiado y `data.id` cambiado;
- recordar que una firma válida prueba origen del evento, no que el importe sea correcto.
- `data.id` de la query es el identificador del recurso que participa en el
  manifiesto de firma; `body.id` es el identificador de la notificación y se
  usa para deduplicar el evento cuando está presente;
- extraer `ts` desde `x-signature`; no asumir la existencia de un header
  separado llamado `x-signature-ts`;
- no usar `x-request-id` ni el timestamp de la firma para construir el
  `event_key`, porque son datos de la entrega y pueden variar entre reintentos;
- el Inbox es la defensa principal contra duplicados. La ventana temporal es
  una defensa contra replay y debe ser compatible con la política de reintentos
  documentada por el proveedor.

### 3.4. Inbox, ACK e idempotencia

La Inbox debe tener una restricción única sobre una clave que incluya como
mínimo:

```text
provider + environment + application_id + topic + provider_event_id
```

`provider_event_id` corresponde a `body.id` cuando Mercado Pago lo entrega.
`data.id` o `query["data.id"]` identifica el recurso de pago y no sustituye al
ID del evento. Si el proveedor no entrega un identificador estable, el agente
debe guardar el evento para reconciliación o revisión y no tratar un hash de
`topic + resource_id + action` como una garantía de unicidad: ese hash puede
colisionar con varias actualizaciones legítimas del mismo pago.

Estados canónicos de transporte de la Inbox:

```text
received
    ↓ claim atómico con lease_until
processing
    ├→ processed
    ├→ failed_retryable → processing
    ├→ failed_permanent
    └→ dead_letter
```

`review_manual` es una disposición de negocio o un caso operativo, no un
estado alternativo que deba mezclarse con el enum de transporte.

Reglas de ACK y deduplicación:

```text
IF la firma es inválida
  THEN rechazar sin aplicar y registrar un evento de seguridad

IF el INSERT atómico de la Inbox falla
  THEN responder 5xx para permitir reintento del proveedor

IF el evento ya está processed, failed_permanent o dead_letter
  THEN responder 200 sin repetir el efecto

IF el evento está received, failed_retryable o tiene lease vencido
  THEN permitir que el worker o Sweeper lo reclame

IF la API de Mercado Pago responde 429/5xx/timeout
  THEN marcar failed_retryable, calcular next_retry_at con backoff y no conceder
```

La inserción debe ser atómica y respaldada por la base de datos:

```sql
INSERT INTO provider_event_inbox
  (provider_event_key, resource_id, status, attempts_count, next_retry_at, payload)
VALUES
  (:scoped_event_key, :resource_id, 'received', 0, NOW(), :redacted_payload)
ON CONFLICT (provider_event_key) DO NOTHING
RETURNING id;
```

El Sweeper debe reclamar registros con una operación atómica equivalente a
`UPDATE ... SET status = 'processing', lease_until = ..., attempts_count =
attempts_count + 1 ... RETURNING ...`, usando `SKIP LOCKED` cuando esté
disponible. No basta con hacer un `SELECT ... FOR UPDATE` y actualizar después.
Debe recuperar eventos `received`, eventos con lease vencido y eventos
`failed_retryable` cuyo `next_retry_at` ya llegó. Si el despacho inmediato de
una cola falla, el evento persistido debe quedar recuperable por el Sweeper.

El lease debe durar más que el timeout máximo de las llamadas del worker, con
margen suficiente para confirmar la transacción. El backoff, el límite de
intentos, el jitter y la transición a `dead_letter` deben estar configurados y
ser observables.

El agente debe separar cinco identificadores o claves operativas:

1. clave idempotente del negocio para crear la intención;
2. clave de idempotencia del proveedor, si existe, para crear el recurso;
3. `provider_payment_id` del pago;
4. `provider_event_id` de cada notificación;
5. `provider_event_key` con ámbito de proveedor, ambiente y aplicación.

### 3.5. Estados de negocio

No todos los estados del proveedor son estados de acceso. Crear una tabla explícita:

| Estado externo | Estado interno sugerido | ¿Concede acceso? | Acción |
|---|---|---:|---|
| `approved`/`accredited` | `approved` | Sí, una vez | Verificar monto, moneda, referencia y cuenta; crear grant |
| `pending` | `pending` | No | Esperar evento posterior y mostrar instrucciones |
| `in_process` | `processing` | No | Reconciliar; no dar crédito por adelantado |
| `authorized` sin captura | `authorized_unsettled` | No, salvo política explícita | Esperar captura/confirmación |
| `rejected` | `rejected` | No | Conservar intento; permitir otro intento si corresponde |
| `cancelled`/`expired` | `cancelled` | No | Cerrar intento no aprobado |
| `in_mediation`/`claim` | `disputed_review` | No activar nuevo acceso | Revisar; no asumir resolución |
| `refunded` | `refunded` | Revocar grant atribuible | Recalcular solo concesiones afectadas |
| `partially_refunded` | `partial_refund_review` | No revocar todo automáticamente | Registrar importe y revisar |
| desconocido | `unknown_review` | No | Conservar respuesta cruda redacted y detener automatismo |

La tabla es una política del SaaS. El agente debe confirmar que los nombres exactos corresponden a la API y conservar `status_detail` sin reducirlo a una etiqueta que borre información.

La transición de acceso es no regresiva para eventos ordinarios de pago:

```text
approved/applied + evento tardío pending, in_process o rejected
  → conservar approved/applied y registrar el evento histórico
```

Esta regla no convierte `approved` en un estado inmutable frente a todo. Los
reembolsos, cancelaciones posteriores, contracargos y alertas de fraude deben
entrar por el flujo de reversión o revisión correspondiente, con su propia
idempotencia y trazabilidad.

### 3.6. Reembolsos, contracargos y fraude

- Un reembolso total es distinto de una cancelación de un pago no aprobado.
- Un reembolso parcial no equivale automáticamente a cancelar el acceso completo.
- Un contracargo puede abrirse después de haber otorgado acceso.
- Una alerta de fraude puede requerir detener la entrega antes de que exista un contracargo final.
- Las compras posteriores del mismo tenant no deben reducirse por una devolución anterior.
- Si no existe una cadena inequívoca `payment → grant → tenant`, pasar a revisión manual.

La política debe definir si se revocan días restantes, créditos restantes, saldo no consumido o solo se bloquean nuevas operaciones. El agente no debe inventar una política financiera a partir del estado del proveedor.

### 3.7. Logs y observabilidad

Registrar en JSON o equivalente estructurado:

```json
{
  "event": "payment_webhook_reconciled",
  "environment": "production",
  "provider": "mercadopago",
  "provider_event_id": "redacted-or-hashed-id",
  "provider_payment_id": "redacted-or-hashed-id",
  "intent_id": "internal-id",
  "tenant_id": "internal-id",
  "old_status": "pending",
  "new_status": "approved",
  "result": "grant_applied",
  "duration_ms": 240
}
```

No registrar:

- Access Tokens o secretos;
- tarjeta, CVV, tokens de tarjeta o documentos completos;
- prompts, texto clínico o audios;
- URLs de checkout completas si exponen datos sensibles;
- payloads completos sin una política de retención y redacción.

Métricas mínimas:

- notificaciones recibidas, válidas, inválidas y duplicadas;
- latencia hasta ack;
- latencia hasta conciliación;
- pagos aprobados, pendientes, rechazados y revisados;
- concesiones duplicadas evitadas;
- discrepancias de monto/moneda/referencia;
- retries, dead letters y casos manuales;
- reembolsos y contracargos abiertos/cerrados;
- diferencias entre pagos aprobados y grants aplicados.

## 4. Matriz de Manejo de Errores y Casos de Borde (Edge Cases)

La columna “Acceso” es la decisión por defecto. El agente puede cambiarla solo con una decisión de producto documentada.

| Caso | Detección | Acción IF/THEN | Acceso por defecto | Evidencia y recuperación |
|---|---|---|---|---|
| Firma ausente | Falta `x-signature` o campos de verificación | IF faltan campos THEN rechazar y no consultar/aplicar | No | Log redacted; revisar configuración del panel |
| Firma inválida | HMAC no coincide | IF mismatch THEN `401/4xx`; no marcar pago | No | Guardar motivo técnico sin secreto; probar rotación |
| Replay | Timestamp fuera de ventana o evento ya aplicado | IF viejo/duplicado THEN registrar y responder sin efecto | Sin cambio | Inbox y clave única |
| Webhook duplicado simultáneo | Dos procesos con mismo evento/payment | IF concurrencia THEN bloquear/insertar una sola concesión | Una sola concesión | Prueba concurrente y constraint |
| Usuario cierra el checkout | No hay retorno o `back_url` | IF no hay retorno THEN esperar Webhook/reconciliación | Sin cambio hasta verificación | Buscar intenciones pendientes |
| Usuario llega a `success` con pago pendiente | Query string dice éxito o estado incompleto | IF API no confirma aprobado THEN mostrar “en verificación” | No | Consultar pago y esperar actualización |
| Preferencia creada, respuesta perdida | Timeout tras POST de creación | IF ambiguo THEN buscar por idempotency/reference antes de crear otra | No | Reconciliar preferencias |
| Preferencia expirada | `expiration_date_to` vencida o `preference_expired` | IF expirada THEN invalidar intento y generar nueva solo con clave nueva | No | Conservar preferencia histórica |
| Pago de menos | Monto verificado menor al snapshot | IF amount != expected THEN discrepancy | No | Revisión; nunca completar por aproximación |
| Pago de más | Monto verificado mayor | IF amount != expected THEN no asignar excedente automáticamente | No o revisión | Política de excedentes y reembolso |
| Redondeo distinto | Diferencia por decimales/float | IF comparación decimal falla THEN usar minor units/Decimal | No | Guardar importes enviados/verificados |
| Moneda distinta | `currency_id` no coincide | IF currency != expected THEN no aplicar | No | Revisar configuración de país/cuenta |
| `external_reference` ausente | Pago no trae referencia utilizable | IF no mapping exacto THEN review_manual | No | Evidencia del pago y del comprador; no adivinar tenant |
| Referencia de otro tenant | La referencia apunta a intención ajena | IF tenant mismatch THEN bloquear y alertar | No | Incidente de integridad |
| `collector_id` incorrecto | Pago de otra cuenta vendedora | IF seller mismatch THEN no aplicar | No | Revisar credenciales/ambiente |
| Test enviado al endpoint productivo | `live_mode=false` o token de prueba | IF environment mismatch THEN aislar en namespace de prueba | No productivo | No mutar datos reales |
| Producción consultada con token test | Error de autorización o datos incoherentes | IF credentials mismatch THEN detener integración | No | Rotar/configurar secretos sin imprimirlos |
| API de Mercado Pago 429/5xx | Status HTTP o timeout | IF transitorio THEN retry con backoff y límite | Sin cambio | Retryable queue/dead letter |
| API devuelve 404 para payment ID | Recurso no encontrado | IF no existe THEN no conceder; no borrar evento | No | Reintento acotado y revisión |
| Estado pendiente | `pending`/`in_process` | IF no aprobado THEN registrar y esperar | No | Reconciliación programada |
| Estado en mediación | `in_mediation`/claim | IF disputa THEN review; no tomar decisión irreversible | Sin nuevo acceso | Consultar recurso de reclamo/contracargo |
| Pago aprobado luego de rechazo | Otro `payment_id` comparte intención válida | IF referencia/monto/moneda coinciden y no hay grant THEN aceptar | Sí, una vez | `payment_attempts` separado de `payments` |
| Pago aprobado duplicado | Otro evento del mismo payment | IF grant exists THEN marcar duplicate | Sin extensión | Constraint por payment/grant |
| Reembolso total | `refunded` confirmado | IF cadena completa coincide THEN revocar solo grant atribuible | Retirar grant restante según política | Ledger y auditoría |
| Reembolso parcial | Importe parcial | IF partial THEN review_manual; no revocar todo | Mantener hasta decisión | Registrar importe y caso |
| Contracargo | Evento de chargeback | IF opened THEN congelar nuevas concesiones o revisar; no borrar historia | Según política documentada | Seguir estado del caso |
| Alerta de fraude | Evento específico del proveedor | IF fraud alert THEN detener entrega/cancelar si corresponde | No entregar | No confiar solo en correo del proveedor |
| Link creado en el Panel | No hay `notification_url` configurable | IF panel link THEN no automatizar activación | No automático | Conciliación humana con evidencia |
| Link compartido por varias personas | Comprador y tenant no son la misma persona | IF payer != account owner THEN usar intención/código de un solo uso | Solo tenant de la intención | No mapear por email |
| Fecha calculada en zona incorrecta | Vencimiento cambia cerca de medianoche | IF timezone mismatch THEN recalcular con política de negocio | No extender extra | Tests de frontera y UTC/local |
| Proveedor cambia campos | Campo nuevo/desconocido o schema version | IF unknown field THEN conservar sin romper; IF missing required THEN review | No | Contract tests y changelog |
| Evento llega después de rollback | versión antigua reenvía evento | IF event valid but already applied THEN idempotent no-op | Sin duplicar | Manifiesto de release |
| Base de datos cae durante aplicación | Timeout/rollback transaccional | IF commit no confirmado THEN devolver retryable; no asumir éxito | Sin cambio confirmado | Reprocesar inbox |
| Ack enviado antes de persistir | Proceso responde y falla antes de guardar | IF no durable record THEN considerarlo perdido y activar reconciliación | Sin acceso automático | Alertar; corregir orden ack/persistencia |
| Cliente manipula plan o precio | Body contiene monto/días/moneda | IF client values differ THEN ignorarlos/rechazar; usar servidor | No si oferta inválida | Test de manipulación |
| Usuario reintenta con doble clic | Dos solicitudes de checkout | IF same idempotency key THEN devolver misma intención | Una preferencia | Prueba de concurrencia |
| Logs exponen secreto | Scanner encuentra token/CVV | IF secret in logs/repo THEN detener release y rotar | No continuar | Incidente de seguridad |

### 4.1. Edge cases proactivos que el agente debe revisar siempre

Además de los problemas conocidos de IPN, duplicados, mapeo, firma y estados, el agente debe buscar expresamente:

1. **Expiración de preferencias:** una URL puede seguir circulando cuando la intención ya no debe cobrarse. El backend debe distinguir una preferencia expirada de una preferencia pagada y no revivirla silenciosamente.
2. **Desincronización temporal:** Mercado Pago, el servidor, la base de datos y el navegador pueden tener relojes o zonas distintas. Los timestamps deben conservarse y las reglas de vencimiento deben estar definidas.
3. **Monto o moneda incoherentes:** redondeos, descuentos, impuestos y conversión pueden producir cobros que no corresponden al plan. La comparación debe realizarse con unidades menores y moneda exacta.
4. **Cambio de ambiente:** una prueba con credenciales sandbox puede llegar a una URL productiva o una configuración de Webhooks puede apuntar al proyecto equivocado. El agente debe comparar señales de ambiente antes de escribir datos.
5. **Reembolsos y contracargos tardíos:** un acceso concedido hoy puede requerir revisión semanas después. La concesión debe conservar la cadena de origen y no sobrescribir compras posteriores.
6. **Pérdida de notificación:** el comprador puede pagar con la pestaña cerrada. El sistema necesita reconciliación, no depender del retorno.
7. **Cambio de esquema del proveedor:** campos opcionales pueden desaparecer, cambiar de tipo o introducir nuevos estados. El parser debe conservar lo desconocido y fallar cerrado cuando falte un campo de seguridad.
8. **Cuenta vendedora incorrecta:** varios Access Tokens pueden ser válidos, pero pertenecer a vendedores distintos. La validación de identidad del collector es obligatoria.
9. **Contaminación de datos de prueba:** un `payment_id` de test o una preferencia de prueba no debe modificar un tenant productivo.
10. **Desacuerdo entre intentos y pagos:** un rechazo inicial no debe bloquear una aprobación posterior válida, pero dos aprobaciones para la misma intención no deben conceder dos veces.

## 5. Checklist de Validación para el Agente

El agente debe marcar cada respuesta como `PASS`, `FAIL`, `N/A documentado` o `REVISIÓN HUMANA`. Un `FAIL` en seguridad, identidad, monto, moneda, ambiente o idempotencia bloquea el despliegue.

### 5.1. Alcance y producto

- [ ] ¿El flujo es pago único manual y no activa `/preapproval` ni débitos automáticos?
- [ ] ¿Está claro si se usa una preferencia/orden creada por el backend o un link creado desde el Panel?
- [ ] ¿Si es un link del Panel se evita prometer activación automática?
- [ ] ¿La unidad vendida está definida: días, créditos, ejecuciones o almacenamiento?
- [ ] ¿La política de cancelación, reembolso parcial, reembolso total y contracargo está aprobada?
- [ ] ¿La entrega del servicio puede detenerse o revisarse si surge fraude?

### 5.2. Identidad y tenant

- [ ] ¿El tenant se identifica antes de crear la intención?
- [ ] ¿La identidad no depende del email, nombre o dispositivo del comprador?
- [ ] ¿La intención pertenece a un único tenant y ambiente?
- [ ] ¿El `external_reference` es generado por servidor, único y no contiene PII?
- [ ] ¿Un comprador distinto del titular puede pagar sin transferir el acceso a otro tenant?
- [ ] ¿Cada actualización valida `tenant_id`, `collector_id` y aplicación?

### 5.3. Oferta, precio y dinero

- [ ] ¿El navegador envía solo un `offer_code`/`plan_id` permitido?
- [ ] ¿El monto, moneda, duración y créditos se resuelven server-side?
- [ ] ¿La intención guarda un snapshot versionado?
- [ ] ¿La comparación usa unidades menores o decimal exacto, nunca `float`?
- [ ] ¿Se verifica el monto real del pago después del webhook?
- [ ] ¿Se rechazan pagos por debajo, por encima o en moneda distinta?
- [ ] ¿La conversión a `unit_price` decimal es exacta y no usa `float`?
- [ ] ¿El comercio y la moneda están configurados como cuenta central de DentoBot en PEN?
- [ ] ¿Se documentan impuestos, descuentos, comisiones y redondeos?

### 5.4. Checkout y retornos

- [ ] ¿La llamada a Mercado Pago usa HTTPS y Access Token solo en backend?
- [ ] ¿La creación tiene una clave de idempotencia propia del negocio?
- [ ] ¿Un timeout ambiguo puede reconciliarse antes de crear otra preferencia?
- [ ] ¿Las `back_urls` apuntan a dominios controlados y separados de la autoridad comercial?
- [ ] ¿El retorno solo muestra estado y nunca activa acceso por sí mismo?
- [ ] ¿La preferencia tiene una expiración compatible con la duración de la intención?
- [ ] ¿La URL productiva no se reutiliza para pruebas de sandbox?

### 5.5. Webhooks

- [ ] ¿Se eligieron Webhooks en vez de IPN para una integración nueva?
- [ ] ¿La URL de Webhooks es pública, HTTPS y está configurada en el ambiente correcto?
- [ ] ¿El secreto de Webhooks está en un gestor de secretos?
- [ ] ¿Se validan `x-signature`, `x-request-id`, `data.id` y timestamp con el algoritmo vigente?
- [ ] ¿La comparación de HMAC es constante?
- [ ] ¿`body.id` se usa como evento y `data.id` como recurso, sin confundirlos?
- [ ] ¿La clave del evento incluye proveedor, ambiente y aplicación?
- [ ] ¿Se registra la notificación en una inbox antes del ack?
- [ ] ¿Un fallo de persistencia produce retryable error y no un falso `200`?
- [ ] ¿La respuesta respeta el límite de tiempo del proveedor?
- [ ] ¿La inserción usa `UNIQUE`/`ON CONFLICT` y no `find` seguido de `insert`?
- [ ] ¿El evento se consulta de nuevo en la API de Mercado Pago?
- [ ] ¿El endpoint no confía en un `status` enviado por el navegador?
- [ ] ¿Se procesan `payment` y, si corresponde al negocio, reclamos/contracargos?

### 5.6. Estados y concesiones

- [ ] ¿Existe una tabla de estados externos a estados internos?
- [ ] ¿Solo `approved`/`accredited` verificado concede acceso?
- [ ] ¿`pending` e `in_process` quedan esperando sin crédito automático?
- [ ] ¿La mediación se conserva para revisión y no se interpreta como aprobación?
- [ ] ¿La concesión tiene una clave única por pago aplicado?
- [ ] ¿Existe una garantía adicional para que una intención no reciba dos grants aprobados?
- [ ] ¿Dos Webhooks concurrentes dejan un solo pago y una sola concesión?
- [ ] ¿Un estado tardío `pending` nunca degrada un estado ya aplicado?
- [ ] ¿Un pago aprobado posterior a un rechazo puede pasar si la intención sigue válida?
- [ ] ¿Los pagos aplicados y los intentos fallidos están separados?
- [ ] ¿La revocación afecta solo la concesión atribuible y no compras posteriores?

### 5.7. Reconciliación y operación

- [ ] ¿Existe un proceso para intenciones pendientes antiguas?
- [ ] ¿Existe un proceso para pagos aprobados sin grant?
- [ ] ¿Existe un proceso para grants sin pago verificable?
- [ ] ¿El Sweeper reclama atómicamente eventos `received`, leases vencidos y retries cuyo `next_retry_at` ya llegó?
- [ ] ¿El backoff, lease, límite de intentos y transición a `dead_letter` están definidos?
- [ ] ¿Se pueden consultar los eventos fallidos desde el dashboard del proveedor?
- [ ] ¿Hay estados `failed_retryable`, `failed_permanent` y `dead_letter`, y una disposición separada `review_manual`?
- [ ] ¿La operación humana puede resolver un pago sin editar directamente el saldo sin evidencia?
- [ ] ¿El runbook incluye payment ID, intent ID, tenant, ambiente, timestamps y evidencia?
- [ ] ¿Se conservan pagos, intenciones, eventos y concesiones durante la retención definida?

### 5.8. Seguridad, privacidad y ambientes

- [ ] ¿No hay Access Tokens, secretos, CVV o datos de tarjeta en Git, frontend o logs?
- [ ] ¿No se envían datos clínicos o PII innecesarios a metadata?
- [ ] ¿Test y production usan cuentas, credenciales, URLs y base de datos separadas?
- [ ] ¿La firma se verifica antes de hacer una operación costosa?
- [ ] ¿Se validan límites de cuerpo, rate limits y timeouts?
- [ ] ¿Los errores técnicos se registran internamente sin mostrarse crudos al comprador?
- [ ] ¿El endpoint de Webhooks no expone datos internos en la respuesta?
- [ ] ¿El proveedor, collector y país son los esperados?

### 5.9. Pruebas obligatorias

- [ ] Crear una preferencia válida en test.
- [ ] Repetir la misma solicitud con la misma clave idempotente.
- [ ] Enviar dos solicitudes concurrentes.
- [ ] Simular firma inválida y timestamp expirado.
- [ ] Simular duplicación del mismo evento.
- [ ] Simular timeout posterior a crear preferencia.
- [ ] Simular usuario que cierra el checkout antes del retorno.
- [ ] Simular pending → approved.
- [ ] Simular rechazo → aprobación posterior.
- [ ] Simular monto distinto y moneda distinta.
- [ ] Simular referencia inexistente y referencia de otro tenant.
- [ ] Simular refund total, partial refund y chargeback.
- [ ] Simular API 429/5xx y caída de la base de datos.
- [ ] Simular preferencia expirada.
- [ ] Verificar que no se conceda acceso en ningún estado ambiguo.
- [ ] Verificar que el test nunca modifique datos productivos.

### 5.10. Criterio de salida del agente

```text
IF todas las pruebas críticas = PASS
   AND no hay secretos expuestos
   AND el ambiente está identificado
   AND existe rollback/reconciliación
   AND el estado del proveedor fue consultado directamente
THEN preparar el release con evidencia, SHA y configuración redactada
ELSE detenerse, explicar el bloqueo y no afirmar que el pago está integrado
```

## 6. Pseudocódigo de referencia agnóstico

### 6.1. Creación de checkout

```text
function create_checkout(authenticated_tenant, offer_code, request_id):
    assert authenticated_tenant.is_valid
    offer = catalog.get_active_offer(offer_code, environment)
    assert offer.exists

    key = idempotency.get_or_create(
        tenant_id=authenticated_tenant.id,
        operation="checkout",
        request_id=request_id
    )

    existing = payment_intents.find_by_idempotency(key)
    if existing exists:
        return existing.checkout_url_or_status

    intent = payment_intents.insert({
        tenant_id: authenticated_tenant.id,
        offer_code: offer.code,
        offer_version: offer.version,
        expected_amount_minor: offer.amount_minor,
        currency: offer.currency,
        units: offer.units,
        environment: environment,
        external_reference: "v1." + random_opaque_id(),
        status: "created",
        idempotency_key: key
    })

    response = provider.create_preference({
        items: server_resolved_items(offer),
        currency_id: offer.currency,
        external_reference: intent.external_reference,
        metadata: safe_metadata(intent),
        notification_url: configured_webhook_url(environment),
        back_urls: controlled_return_urls(environment),
        expiration: policy_for(offer)
    }, provider_idempotency_key=key)

    if response.ambiguous:
        return reconcile_creation_before_retry(intent)

    if response.failed:
        payment_intents.mark_failed(intent.id, redacted_reason=response.code)
        raise controlled_checkout_error

    payment_intents.attach_provider_preference(
        intent.id,
        preference_id=response.id,
        checkout_url=response.init_point
    )
    return response.init_point
```

### 6.2. Recepción y aplicación del Webhook

```text
function receive_webhook(request):
    envelope = read_raw_envelope(request)

    if not verify_provider_signature(envelope):
        audit("invalid_signature")
        return HTTP_401

    event_id = envelope.body.id
    resource_id = envelope.query["data.id"]
    topic = envelope.body.type
    action = envelope.body.action

    if missing(event_id) or missing(resource_id) or missing(topic):
        stored_for_review = inbox.store_for_manual_review(
            redacted_envelope(envelope)
        )
        if not stored_for_review:
            return HTTP_503
        return HTTP_200

    event_key = scoped_event_key(
        provider="mercadopago",
        environment=envelope.environment,
        application_id=envelope.application_id,
        topic=topic,
        provider_event_id=event_id
    )

    // La deduplicación se decide en la base de datos, no con find seguido de insert.
    inserted = database.execute_atomic_insert("""
        INSERT INTO provider_event_inbox
          (provider_event_key, resource_id, status, attempts_count,
           next_retry_at, payload)
        VALUES
          (:event_key, :resource_id, 'received', 0, NOW(), :payload)
        ON CONFLICT (provider_event_key) DO NOTHING
        RETURNING id
    """, {
        event_key: event_key,
        resource_id: resource_id,
        payload: redact_sensitive(envelope)
    })

    if database_error:
        return HTTP_503

    if not inserted:
        existing = inbox.get(event_key)
        if existing.status in ["processed", "failed_permanent", "dead_letter"]:
            return HTTP_200
        // received, failed_retryable o lease vencido: el worker/Sweeper reanudará.

    try_dispatch_async_worker(event_key)
    // Si el despacho falla, el registro durable queda recuperable por el Sweeper.
    return HTTP_200


function process_webhook(event_key):
    event = inbox.claim_atomically(
        event_key,
        statuses=["received", "failed_retryable", "processing"],
        lease_seconds=configured_lease_seconds,
        require_retry_due=true,
        max_attempts=configured_max_attempts
    )

    if event is NULL:
        return

    payment_id = event.resource_id

    provider_payment = provider.get_payment(payment_id)
    if provider_payment.transient_error:
        inbox.mark_retryable_with_backoff(event_key)
        return

    if provider_payment.not_found:
        inbox.mark_failed_permanent(event_key, "payment_not_found")
        return

    intent = payment_intents.find_exactly_by_reference(
        provider_payment.external_reference
    )

    if intent.missing or not commercial_fields_match(intent, provider_payment):
        inbox.mark_failed_permanent(event_key, "commercial_mismatch")
        return

    if provider_payment.is_refund_or_chargeback_event:
        process_reversal_in_separate_idempotent_flow(event_key, provider_payment)
        return

    transaction:
        payment_attempts.upsert(provider_payment)

        if provider_payment.status != "approved":
            payment_intents.record_non_approved_without_downgrading_applied(
                intent, provider_payment
            )
            inbox.mark_processed(event_key, "no_grant")
            return

        lock intent for update

        if grants.exists_for_payment(provider_payment.id):
            inbox.mark_processed(event_key, "duplicate_grant")
            return

        if grants.exists_applied_for_intent(intent.id):
            inbox.mark_processed(event_key, "second_approved_payment_review")
            create_reconciliation_case(intent, provider_payment)
            return

        payment = payments.insert_once(intent, provider_payment)
        grant = grants.insert_once(payment, intent.offer_snapshot)
        access.recalculate_for_tenant(intent.tenant_id)
        inbox.mark_processed(event_key, "grant_applied")

    // El pago, grant, acceso e Inbox se confirman en el mismo COMMIT.
    // Si una operación falla, todo hace rollback y el Sweeper puede reintentar.


function sweep_inbox():
    claimed_events = database.atomic_claim_batch("""
        UPDATE provider_event_inbox
        SET status = 'processing',
            lease_until = NOW() + :lease,
            attempts_count = attempts_count + 1
        WHERE (
            status = 'received'
            OR (status = 'processing' AND lease_until < NOW())
            OR (status = 'failed_retryable' AND next_retry_at <= NOW())
        )
          AND attempts_count < :max_attempts
        RETURNING provider_event_key
    """)

    for event_key in claimed_events:
        dispatch_worker(event_key)
```

## 7. Fuentes oficiales y mantenimiento

El agente debe revisar la documentación oficial del país y producto antes de
generar código porque los nombres de endpoints, estados, campos y
recomendaciones pueden cambiar. Las URLs de esta tabla son parte de la
trazabilidad de la guía y no deben sustituirse por resúmenes de terceros.

**Fecha de consulta de esta edición:** 2026-09-19 (`America/Lima`).

| Tema | URL oficial | Producto / país | Decisión o regla que respalda |
|---|---|---|---|
| Webhooks, firma HMAC, `x-request-id`, `data.id`, ACK y reintentos | [Webhooks de Mercado Pago](https://www.mercadopago.com.pe/developers/es/docs/checkout-bricks/additional-content/your-integrations/notifications/webhooks) | Checkout Pro / Perú | Usar Webhooks, validar la firma, consultar el recurso y responder solo después de una persistencia durable. |
| IPN y migración | [IPN y su migración a Webhooks](https://www.mercadopago.com.pe/developers/es/docs/adobe-commerce/resources/notifications/ipn) | Notificaciones / Perú | IPN es legacy; una notificación no firmada no concede acceso y debe quedar en cuarentena o ser retirada de forma controlada. |
| Crear una preferencia | [Crear una preferencia de pago](https://www.mercadopago.com.pe/developers/es/reference/online-payments/checkout-pro-preferences/create-preference/post) | Checkout Pro vía Preferences API / Perú | El backend crea la preferencia y controla ítems, importes, moneda, `external_reference` y URLs. |
| Obtener y verificar un pago | [Obtener un pago](https://www.mercadopago.com.pe/developers/es/reference/online-payments/checkout-pro-preferences/get-payment/get) | Checkout Pro / Perú | El Webhook nunca es autoridad financiera por sí solo; el backend consulta el pago real antes de aplicar acceso. |
| URLs de retorno y `auto_return` | [Configurar URLs de retorno](https://www.mercadopago.com.pe/developers/es/docs/checkout-pro-preferences/configure-back-urls) | Checkout Pro vía Preferences API / Perú | `back_urls` y `auto_return` solo controlan la experiencia de retorno; no activan el servicio. Las URLs deben ser controladas y HTTPS. |
| Modo binario | [Binary mode](https://www.mercadopago.com.pe/developers/es/docs/checkout-pro-preferences/additional-settings/binary-mode) | Checkout Pro vía Preferences API / Perú | DentoBot mantiene `binary_mode = false` para permitir estados pendientes o en revisión; solo `approved` concede acceso. |
| Reembolsos y cancelaciones | [Reembolsos y cancelaciones](https://www.mercadopago.com.pe/developers/es/docs/checkout-pro-preferences/additional-settings/refunds-and-cancellations) | Checkout Pro vía Preferences API / Perú | Los reembolsos y contracargos tienen un flujo separado de la activación inicial y deben ser idempotentes. |
| Preferences API frente a Orders API | [Vista general de Checkout Pro y alternativas API](https://www.mercadopago.com.pe/developers/es/reference/online-payments/checkout-pro-orders/overview) | Checkout Pro / Perú | DentoBot conserva Preferences API; una migración a Orders API requiere una decisión y validación separadas. |

### Reglas para usar las fuentes

- Las URLs anteriores son referencias oficiales de Mercado Pago para Perú; el
  agente debe confirmar que el país, la aplicación y el producto coincidan con
  el entorno donde ejecutará el cambio.
- La documentación del proveedor no reemplaza las invariantes de DentoBot:
  idempotencia, una sola concesión por intención, aislamiento por tenant,
  precios server-side y consulta directa del pago.
- Si una página oficial recomienda otra API para integraciones nuevas, el
  agente no debe migrar automáticamente el proyecto. Debe registrar la
  diferencia y preparar un ADR separado.
- Si una URL cambia, deja de existir o modifica el contrato descrito, se debe
  guardar la nueva URL, la fecha de verificación y el impacto antes de cambiar
  código.
- No usar blogs, foros o respuestas de otras IA como autoridad única para
  definir firmas, estados, monedas, reintentos o contratos de pago.

### Regla de actualización

Revisar esta guía cuando ocurra cualquiera de estos eventos:

- Mercado Pago anuncie la descontinuación del flujo usado;
- cambie la documentación de firma, estados o reintentos;
- se migre de Preferences API a Orders API;
- se introduzca un nuevo país, moneda, vendedor o marketplace;
- el negocio cambie de pago único a cobro recurrente;
- se modifique la política de reembolsos, contracargos o concesiones;
- aparezca una discrepancia entre el comportamiento observado y la documentación oficial.

La guía explica una arquitectura segura; no autoriza a ignorar el contrato actual de la API, la política de Mercado Pago, las leyes aplicables ni las decisiones de negocio del SaaS/AaaS.
