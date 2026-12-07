# 0016. Reembolsos parciales y estados ambiguos en revisión manual
- **Fecha:** 2026-09-15
- **Estado:** Aceptado

## Contexto

El acceso de DentoBot se concede mediante pases prepago y un ledger que vincula
intención, pago, concesión y suscripción. Un reembolso total aprobado puede
atribuirse a una concesión completa cuando la cadena interna y el importe
coinciden. Un reembolso parcial, un contracargo, una mediación o un estado
ambiguo no permiten saber de forma segura cuánto saldo debe revocarse ni si
existen compras posteriores.

El equipo trabaja con pagos únicos, una infraestructura serverless y una
ventana operativa pequeña; no hay un sistema contable externo ni reglas de
asignación suficientemente probadas para automatizar casos parciales sin
riesgo de quitar acceso pagado. Se evaluó mapear cualquier evento de reembolso
al estado `reembolsado` y revocar el pase completo, o dejar cada caso incierto
en revisión manual. La primera alternativa es simple pero puede afectar
compras posteriores o revocar días indebidos.

## Decisión

Solo un estado `refunded` total, con importe completo confirmado y cadena
intención → pago → concesión → suscripción validada, puede revocar
automáticamente la concesión correspondiente. Los estados
`partially_refunded`, `charged_back`, `in_mediation` y cualquier respuesta
ambigua se registran y quedan en `revision_manual`; no revocan
automáticamente todo el pase. Eventos repetidos son idempotentes. La RPC
existente conserva la validación de la cadena y no se crea un endpoint público
nuevo.

## Consecuencias

- Se evita revocar saldo o compras posteriores sin atribución suficiente.
- Se conserva la trazabilidad del proveedor y de la concesión interna.
- Un reembolso parcial o un contracargo requiere intervención operativa.
- El acceso podría mantenerse temporalmente mientras se resuelve un caso
  ambiguo.
- La revisión manual necesita un runbook y puede aumentar el tiempo de
  resolución de incidencias financieras.

### Disparador de reevaluación (Review Trigger)

Reevaluar si se acumulan cinco casos `revision_manual` en 30 días, o si el
proveedor ofrece un estado final y una referencia de importe que permita
atribuir parciales con precisión en al menos 20 casos consecutivos.
