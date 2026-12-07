# 0018. Trial y onboarding atómicos por tenant
- **Fecha:** 2026-09-16
- **Estado:** Aceptado

## Contexto

DentoBot debe crear o recuperar un tenant de Telegram, preparar su catálogo y
garantizar una suscripción de prueba utilizable. También debe impedir que dos
confirmaciones concurrentes consuman dos veces el límite de 30 cotizaciones
emitidas. El sistema corre en Edge Functions serverless con PostgreSQL en
Supabase; no había presupuesto operativo ni evidencia de volumen que
justificaran colas, workers o un servicio de coordinación externo.

La implementación anterior distribuía el onboarding entre varias llamadas HTTP
y verificaba el acceso antes de reclamar la emisión. Entre esas llamadas podía
haber una carrera: dos `/start` podían intentar crear recursos a la vez, o dos
confirmaciones podían observar el mismo contador antes de reservar la emisión.
Además, el contrato público de Telegram y las tablas históricas debían
conservarse sin una reescritura ni una migración destructiva.

Se evaluó mantener las llamadas separadas, añadir una cola general o resolver la
concurrencia en el cliente. Se descartaron porque dejaban ventanas de
inconsistencia, añadían infraestructura prematuramente o no constituían una
garantía de autorización. La solución debía usar las transacciones y bloqueos
que ya ofrece la base de datos, sin cambiar las rutas públicas.

## Decisión

Se utilizan dos RPC internas, protegidas para `service_role`:

- `obtener_o_crear_dentista_onboarding` serializa por `id_telegram`, crea o
  recupera el dentista, clona de forma idempotente el catálogo y crea el trial
  solo si no existe historial comercial. Todos los pasos forman una única
  transacción y marcan `onboarding_completo` al finalizar.
- `reclamar_cotizacion_emision_v3` bloquea la cotización y la suscripción,
  cuenta cotizaciones confirmadas y emisiones reservadas, evalúa el estado
  comercial y reclama la emisión en la misma transacción. Devuelve estados
  explícitos (`reclamada`, `ya_en_proceso`, `prueba_agotada`, `sin_acceso` o
  `error_acceso`) para que el bot responda de forma controlada.

La emisión solo continúa cuando la RPC devuelve `reclamada`; no se usa una
comprobación de acceso separada como autorización final. El contrato HTTP de
Telegram, el límite vigente, los precios, los pagos y el flujo de entrega del
PDF permanecen sin cambios.

## Consecuencias

- Dos altas simultáneas del mismo chat convergen en un solo tenant, catálogo y
  trial utilizable.
- El límite del trial se decide y reserva atómicamente, evitando que una
  carrera consuma más emisiones de las permitidas.
- Los estados de bloqueo son observables y no exponen códigos técnicos al
  usuario.
- La lógica comercial crítica queda en PostgreSQL y requiere permisos
  `service_role`, por lo que debe verificarse junto con el esquema desplegado.
- Los bloqueos `FOR UPDATE` pueden aumentar la espera cuando existen muchas
  operaciones simultáneas del mismo tenant; esta fase no incorpora una cola ni
  un sistema de reintentos distribuido.
- El runtime del bot debe desplegarse antes de que el cambio de código sea
  efectivo; la migración es forward-only y no debe duplicarse si ya existe en
  Supabase.

### Disparador de reevaluación (Review Trigger)

Reevaluar si el p95 de espera de las RPC supera 500 ms durante 30 días, si se
detectan dos o más onboardings parciales en un mes, o si el volumen supera
10.000 emisiones mensuales y los bloqueos de tenant requieren coordinación
durable.
