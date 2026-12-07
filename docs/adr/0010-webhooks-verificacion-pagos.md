# 0010. Verificar pagos antes de conceder acceso
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

Mercado Pago puede entregar eventos duplicados, fuera de orden o con estados
que no conceden acceso. Una firma válida autentica el origen del evento, pero
no garantiza por sí sola que el pago corresponda a la intención, monto, moneda
y tenant correctos.

La decisión se tomó con Mercado Pago como dependencia externa y con un webhook
que corre en una Edge Function, sin una cola distribuida ni un procesador de
pagos independiente. El MVP necesitaba mantener bajo el costo de operación y
resolver la confirmación usando las tablas e intención interna existentes, con
timeouts y reintentos controlados en lugar de incorporar otra infraestructura.

Se evaluó confiar en el webhook, aceptar el estado enviado por el cliente o
combinar firma, consulta directa al proveedor y aplicación interna idempotente.
La última alternativa conserva la autoridad en el servidor y permite tratar
reintentos sin duplicar días.

## Decisión

El webhook valida la firma, consulta el pago real en Mercado Pago, exige estado
`approved`, monto y moneda PEN correctos, correlaciona la intención y el tenant,
y aplica el resultado de forma atómica e idempotente. Los estados pendientes,
rechazados, cancelados o reembolsados no activan acceso.

## Consecuencias

- Un evento externo no puede conceder acceso sin validación comercial completa.
- Los reintentos no duplican pagos, días ni intenciones.
- El flujo depende de la disponibilidad de Mercado Pago y necesita timeouts y
  manejo de errores.
- La trazabilidad requiere conservar identificadores externos sin exponer
  tokens ni datos de tarjeta.

### Disparador de reevaluación (Review Trigger)

Reevaluar si la tasa de entregas fallidas del webhook supera el 1 % en una
ventana de 7 días, o si el p95 entre el evento recibido y la conciliación
aprobada supera 5 minutos en 100 eventos consecutivos; ambas señales pueden
requerir una cola, reconciliación programada o una revisión del contrato del
proveedor.
