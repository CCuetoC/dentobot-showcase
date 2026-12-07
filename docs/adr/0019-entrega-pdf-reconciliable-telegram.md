# 0019. Entrega de PDF reconciliable sin reenvío ciego
- **Fecha:** 2026-09-16
- **Estado:** Aceptado

## Contexto

DentoBot genera el PDF dentro de una Edge Function y lo entrega mediante la
API de Telegram. La operación puede terminar el envío externo y fallar antes
de persistir el `message_id`, o puede quedar sin respuesta por un timeout. En
esos casos no existe certeza suficiente para decidir que el archivo nunca
llegó. Reenviar automáticamente podría entregar dos PDFs y aumentar dos veces
el contador de cotizaciones.

El proyecto sigue en MVP piloto, con presupuesto de infraestructura limitado,
runtime serverless y Telegram como proveedor externo. No había evidencia de
volumen que justificara una cola durable, un worker separado o un outbox
distribuido. La base de datos ya contenía columnas y RPC protegidas para
representar el intento y sus estados, por lo que la solución debía ser
incremental, compatible con el contrato actual y sin una migración nueva.

Se evaluó liberar siempre el lease ante cualquier error, reenviar de forma
automática o dejar la cotización bloqueada sin información operativa. La
primera y la segunda opción podían duplicar entregas; la tercera dificultaba
resolver el caso. Se necesitaba distinguir un rechazo definitivo antes de
enviar de un resultado ambiguo después de contactar a Telegram.

## Decisión

Se conserva la máquina de estados por intento:

```text
pendiente → emitiendo → entregado → confirmado
                         ↘ entrega_incierta
```

Los rechazos HTTP definitivos de Telegram antes de aceptar el archivo liberan
el intento para un retry manual. Los timeouts, errores de red, respuestas 5xx,
respuestas incompletas o fallos de persistencia posteriores al envío marcan o
conservan `entrega_incierta`. Una entrega incierta no se libera ni se reenvía
automáticamente; se resuelve con el runbook usando tenant, cotización,
intento, `message_id`, antigüedad y verificación visual del chat.

La confirmación es idempotente y queda limitada por tenant, cotización e
intento. Los mensajes que contienen nombres, servicios, piezas, pacientes o
datos de perfil se envían sin `parse_mode`; Markdown se reserva para textos
estáticos. No se agregan endpoints públicos, colas ni cambios al modelo
comercial.

## Consecuencias

- Se evita el reenvío ciego cuando Telegram pudo haber aceptado el PDF.
- El contador de cotizaciones y la confirmación mantienen una sola trayectoria
  idempotente.
- Los errores definitivos antes del envío siguen permitiendo una repetición
  manual controlada.
- Los casos ambiguos requieren revisión operativa y no se resuelven solos.
- La reconciliación visual del chat depende de la disponibilidad de Telegram y
  de una operación con `service_role`.
- La solución no ofrece todavía una cola durable ni reconciliación automática;
  esa complejidad queda fuera del MVP hasta que exista evidencia de volumen.

### Disparador de reevaluación (Review Trigger)

Reevaluar si se registran dos o más entregas inciertas por cada 1.000 PDFs en
un periodo de 30 días, si la revisión manual tarda más de 15 minutos por caso
en el p95, o si el volumen supera 10.000 PDFs mensuales y justifica una cola
durable con reintentos controlados.
