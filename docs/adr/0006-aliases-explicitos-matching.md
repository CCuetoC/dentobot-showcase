# 0006. Aliases explícitos para matching clínico
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

Los dentistas pueden usar abreviaciones útiles, pero una coincidencia implícita
por subconjunto de palabras puede convertir un procedimiento parecido en el
procedimiento equivocado. Un matching exacto inmediato protegería la precisión,
pero podría romper expresiones válidas ya utilizadas.

La decisión se tomó durante una transición de catálogo con poco tiempo para
inventariar todas las abreviaciones reales y sin presupuesto para un motor de
búsqueda especializado. El matching debía seguir ejecutándose en TypeScript
dentro de la Edge Function, usando la normalización Unicode y el catálogo del
tenant ya disponibles, sin enviar precios ni datos de otros tenants al modelo.

Se evaluó exigir exactitud desde el primer cambio, mantener indefinidamente la
heurística de palabras o registrar aliases explícitos por tenant. Se eligió la
tercera alternativa, con una transición controlada para inventariar las formas
históricas antes de retirar la heurística.

## Decisión

El diseño usa nombre canónico normalizado, código normalizado y aliases
explícitos pertenecientes al tenant. Un alias no puede apuntar a dos servicios
del mismo tenant. La base `catalogo_servicios_aliases` se implementó con RLS,
unicidad por tenant y acceso exclusivo del servidor. Tras revisar 186
cotizaciones se registraron `Profilaxis` y `Resina Simple` como las únicas
abreviaciones históricas no ambiguas; `Corona`, `Exodoncia`, `Endodoncia`,
`Blanqueamiento` y `Resina Compuesta` permanecen ambiguas. El resolver acepta
únicamente nombre, código o alias explícito y solicita aclaración en los demás
casos.

## Consecuencias

- Las abreviaciones aprobadas quedan documentadas y auditables.
- Se reduce el riesgo de seleccionar silenciosamente un servicio parecido.
- Las abreviaciones nuevas requieren una carga explícita por tenant y una
  revisión de ambigüedad antes de quedar activas.
- Las expresiones no registradas ya no se resuelven silenciosamente; pueden
  requerir una aclaración adicional del dentista.
- Los aliases registrados se mantienen auditables y no pueden apuntar fuera del
  catálogo activo del tenant.

### Disparador de reevaluación (Review Trigger)

Reevaluar el diseño si más del 5 % de las solicitudes de los últimos 14 días
terminan en `SERVICIO_NO_ENCONTRADO` por abreviaciones legítimas, o si una
revisión de 1.000 coincidencias encuentra al menos un servicio asignado
incorrectamente; una colisión de alias dentro del mismo tenant obliga a
reevaluar de inmediato.
