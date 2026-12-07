# 0003. Separar rol administrativo y estado comercial
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

El sistema necesita distinguir permisos administrativos de la condición
comercial de una cuenta. Un administrador puede tener un tenant propio y una
cuenta exenta puede no pagar sin por ello recibir permisos administrativos.

La decisión se tomó mientras cada dentista seguía modelado como tenant en
Supabase y la identidad de Supabase Auth todavía no estaba integrada con todos
los flujos. Con tiempo de implementación limitado, se necesitaba una regla
auditable que funcionara con las columnas y RPC existentes, sin construir una
matriz completa de autorización ni inferir permisos desde datos de contacto.

Se descartó inferir privilegios desde el email, el nombre o texto que contenga
“admin”, porque genera falsos positivos. También se descartó usar un único campo
para representar simultáneamente autorización y facturación.

## Decisión

`rol_acceso` representa autorización funcional y `suscripciones.estado`
representa acceso comercial. Las cuentas exentas se identifican por el estado
`exenta` en `suscripciones`, nunca por texto libre o por email.

## Consecuencias

- Las consultas administrativas y comerciales tienen responsabilidades claras.
- Las cuentas exentas no contaminan automáticamente las métricas de clientes.
- Se evita una regla frágil basada en nombres o correos.
- Las consultas, RPC y pruebas deben mantener separados ambos conceptos.
- La separación agrega más condiciones explícitas y exige revisar ambos datos
  al diseñar una nueva función de administración.

### Disparador de reevaluación (Review Trigger)

Reevaluar si se introducen cuatro o más roles funcionales distintos, o si una
cuenta exenta necesita permisos diferentes de los que actualmente expresa
`rol_acceso`; esas condiciones indicarían que la separación actual ya no cubre
la matriz de autorización.
