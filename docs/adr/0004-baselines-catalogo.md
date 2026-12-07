# 0004. Separar los baselines del catálogo
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

En la evolución del catálogo aparecieron tres conceptos distintos: la plantilla
global oficial inicial, la lista privada que el dentista ve y utiliza, y la
auditoría histórica de Dentalink. Sumarlos produce cifras que no corresponden a
ninguna vista real del producto.

La decisión se tomó con un catálogo operativo cerrado de 245 servicios, una
plantilla histórica de 116 servicios y una auditoría heredada, mientras el
equipo no tenía tiempo ni necesidad de ejecutar una migración masiva o de
revisar manualmente cada activación. La infraestructura de Supabase permitía
conservar las fuentes, pero no justificaba duplicarlas o importarlas
automáticamente durante el MVP.

Se evaluó reportar un único total combinando todas las fuentes, usar solamente
la plantilla global o conservar métricas separadas. Se eligió la última opción
para evitar activar o importar registros históricos sin decisión explícita.

## Decisión

El baseline operativo vigente es la lista privada visible del dentista, con 245
servicios activos. Los 116 servicios corresponden a la plantilla oficial inicial
histórica. La auditoría Dentalink se mantiene separada y no se cuenta como parte
del catálogo operativo.

## Consecuencias

- Las métricas de catálogo pueden explicar exactamente qué conjunto están
  contando.
- Se evita importar o activar servicios legacy por una suma accidental.
- Los informes deben etiquetar `oficiales_activas`, `personalizadas_activas`,
  `operativas_visibles`, globales, legacy o auditoría.
- La existencia de varios baselines exige más cuidado al redactar consultas y
  evita comparaciones históricas engañosas.

### Disparador de reevaluación (Review Trigger)

Reevaluar si la lista operativa aprobada se desvía más de un 10 % del baseline
de 245 servicios, o si deben coexistir dos o más versiones oficiales activas
para distintos países o líneas de producto; en ambos casos habría que revisar
la definición y versionado de los baselines.
