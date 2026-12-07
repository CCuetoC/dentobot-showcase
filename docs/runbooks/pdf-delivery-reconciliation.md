# Runbook: reconciliación de entrega de PDF por Telegram

## Propósito

Resolver de forma manual una emisión cuyo resultado externo es incierto sin
reenviar automáticamente el PDF. El objetivo es conservar una sola emisión y
evitar que el contador de cotizaciones aumente dos veces.

## Estados técnicos

```text
pendiente → emitiendo → entregado → confirmado
                         ↘ entrega_incierta
```

- `pendiente`: todavía no existe un intento activo.
- `emitiendo`: el backend reclamó la cotización y está generando o enviando el PDF.
- `entregado`: Telegram devolvió un `message_id` y este quedó persistido; falta
  la confirmación final de la cotización.
- `confirmado`: la entrega y el efecto comercial quedaron confirmados.
- `entrega_incierta`: Telegram pudo aceptar el archivo, pero el backend no
  pudo confirmar de forma segura el resultado. No se libera ni se reenvía
  automáticamente.

## Procedimiento

1. Identificar en los logs estructurados el tenant, `cotizacion_id` e
   `intento_id`. No copiar tokens, audios ni texto clínico completo.
2. Consultar en `cotizaciones_tracker` `emision_estado`,
   `emision_intento_id`, `pdf_telegram_message_id`,
   `emision_iniciada_at` y `dentista_id`.
3. Verificar visualmente en el chat `Dr. Dento Bot` del tenant correcto el
   intervalo aproximado, el nombre del archivo y el documento recibido.
4. Si el PDF existe y el `message_id` coincide, ejecutar la confirmación
   idempotente `confirmar_entrega_cotizacion` con el tenant, la cotización, el
   intento y el `message_id` correctos.
5. Si la generación o la llamada a Telegram falló antes de intentar enviar el
   archivo y el error fue un rechazo definitivo, liberar el mismo intento con
   `liberar_cotizacion_emision` y permitir un retry manual.
6. Si no se puede determinar si Telegram aceptó el archivo, conservar
   `entrega_incierta` y escalar para revisión. No enviar otro PDF a ciegas.

## Reglas de seguridad

- Todas las operaciones requieren `service_role` y el tenant correcto.
- Nunca confirmar por `cotizacion_id` solamente.
- No borrar mensajes de Telegram automáticamente.
- No cambiar manualmente el total, los días ni el contador.
- Un retry del mismo `update_id` no debe generar otro PDF.
- Un error de base de datos después de que Telegram devolvió `message_id`
  conserva la incertidumbre; no autoriza una nueva emisión.

## Resultado esperado

Una cotización entregada cuenta una sola vez; una entrega incierta conserva su
trazabilidad; y solo los fallos conocidos antes del envío permiten liberar el
intento para una repetición manual.
