# 0014. Retención conservadora sin purga automática
- **Fecha:** 2026-09-15
- **Estado:** Aceptado

## Contexto

DentoBot conserva pagos, intenciones, eventos de webhook, estados de entrega,
cotizaciones y métricas para mantener trazabilidad e idempotencia. El MVP aún
no tiene una exportación por tenant, un flujo de eliminación autorizado ni un
restore drill reproducible en el entorno local actual.

El equipo tiene infraestructura limitada y no existe todavía una política de
negocio aprobada que determine cuánto tiempo deben conservarse los datos
clínicos o financieros. Automatizar un `DELETE` por antigüedad podría romper la
reconciliación de pagos, permitir reprocesar un `update_id` antiguo o eliminar
información que el dentista todavía necesita.

Se evaluó purgar por fechas fijas, conservar solo agregados o mantener los
registros hasta contar con exportación y respaldo verificables. Se eligió la
opción conservadora para evitar pérdida irreversible y preservar las
invariantes del sistema.

## Decisión

No habrá purga automática ni job destructivo en el MVP. Los pagos, intenciones,
concesiones, eventos de idempotencia y auditoría se conservan para trazabilidad.
Las cotizaciones y métricas permanecen disponibles mientras exista la cuenta,
y una futura reducción de retención deberá preservar los agregados necesarios y
validar el impacto sobre idempotencia y soporte.

La política operativa queda documentada en
`docs/data-lifecycle.md`. Cualquier eliminación futura requiere exportación,
respaldo verificable, alcance por tenant, aprobación del propietario y un
procedimiento forward-only o reversible.

## Consecuencias

- Se evita borrar pagos, datos clínicos o eventos por una suposición de
  antigüedad.
- Se preserva la idempotencia de Telegram y la trazabilidad de Mercado Pago.
- El almacenamiento puede crecer y todavía no existe un mecanismo de derecho
  de eliminación autoservicio.
- La política no sustituye una revisión legal o contractual de privacidad.
- El restore drill requiere un entorno descartable; no se ejecutará sobre
  producción.

### Disparador de reevaluación (Review Trigger)

Reevaluar si se solicita eliminación de datos de un tenant, si el costo de
almacenamiento supera el presupuesto aprobado o si existe un exportador y un
backup verificables que permitan una purga reversible y auditable.
