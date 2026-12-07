# 0013. Lease recuperable para webhooks de Telegram
- **Fecha:** 2026-09-15
- **Estado:** Aceptado

## Contexto

El webhook de Telegram reclama cada `update_id` antes de procesarlo para evitar
duplicados. La infraestructura es serverless: una instancia puede terminar o
perder conectividad después de registrar `processing` y antes de marcar el
resultado. Sin una señal temporal, ese update queda bloqueado indefinidamente y
Telegram no puede obtener una ejecución posterior.

En el MVP se necesitaba resolver la recuperación sin introducir colas, workers o
un outbox distribuido. El presupuesto de infraestructura, el límite de ejecución
de Edge Functions y la dependencia de Telegram como reintentador favorecían un
lease corto en la tabla existente. También debía conservarse el límite de tres
intentos para no producir mensajes o PDFs duplicados.

Se evaluó dejar `processing` permanente, reclamarlo inmediatamente o añadir una
cola externa. La primera opción puede bloquear actualizaciones; la segunda
puede duplicar una ejecución concurrente; la tercera amplía la arquitectura sin
evidencia de volumen que la justifique.

## Decisión

La tabla `telegram_webhook_updates` registra `processing_started_at`. Un update
en `processing` se considera todavía concurrente durante 15 minutos. Solo
después de ese lease puede reclamarse, incrementando `intentos`; si ya alcanzó
el máximo de tres intentos, pasa a `dead_letter`.

Los estados `processed` y `dead_letter` nunca se reprocesan. Los fallos normales
continúan usando la transición existente a `failed`, y el marcado de éxito limpia
el lease. La decisión se implementa mediante la RPC protegida
`reclamar_update_telegram`, sin cambiar el contrato HTTP del webhook ni agregar
infraestructura externa. Un duplicado ya procesado responde de forma idempotente;
no se usa `503` o `429` indiscriminadamente para todos los duplicados. La
entrega de PDF incierta tampoco se reenvía a ciegas: se reconcilia con su
intento y `message_id` antes de emitir otro documento.

## Consecuencias

- Un proceso que muere deja de bloquear indefinidamente el `update_id`.
- Las ejecuciones concurrentes dentro de los 15 minutos siguen siendo
  duplicados y no generan una segunda cotización.
- Se conserva la trazabilidad y el límite de tres intentos.
- La recuperación no distingue por sí sola entre un proceso lento y uno muerto;
  un lease demasiado corto podría permitir concurrencia, mientras uno demasiado
  largo retrasa la recuperación.
- Los casos que llegan a `dead_letter` siguen requiriendo observabilidad y
  revisión operativa; esta decisión no crea una cola de reparación automática.

### Disparador de reevaluación (Review Trigger)

Reevaluar si el p95 de procesamiento legítimo supera 10 minutos, si aparecen
dos o más duplicados atribuidos a expiración del lease en un periodo de 30 días,
o si el volumen requiere una cola durable y una política de reintentos separada.
