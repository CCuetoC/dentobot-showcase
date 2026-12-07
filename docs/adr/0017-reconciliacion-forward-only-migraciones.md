# 0017. Reconciliación forward-only del historial de migraciones
- **Fecha:** 2026-09-15
- **Estado:** Aceptado

## Contexto

El proyecto tiene 56 archivos SQL en el checkout y 119 entradas registradas
en Supabase. La diferencia incluye migraciones funcionales, auditorías e
importaciones históricas de Dentalink y nombres que no tienen una copia local.
El historial remoto ya sostiene producción; editar `schema_migrations`, borrar
entradas o crear migraciones vacías para igualar conteos podría ocultar qué se
ejecutó y afectar datos existentes.

La decisión se tomó con una base de datos compartida, presupuesto operativo
limitado y sin una ventana segura para reconstruir producción. Se evaluó
reescribir el historial remoto, crear archivos vacíos de compatibilidad o
conservar la diferencia documentada y aplicar correcciones nuevas. Solo la
última opción mantiene trazabilidad y permite reproducir el esquema funcional
desde cero en un entorno descartable.

## Decisión

El historial remoto se conserva sin reparación destructiva. Las futuras
correcciones se implementan como migraciones nuevas, ordenadas y forward-only;
no se edita `schema_migrations`, no se usa `migration repair` para ocultar una
diferencia y no se crean migraciones vacías para copiar entradas históricas.
Cada migración nueva debe probarse desde cero en un entorno descartable,
aplicarse de forma controlada y verificarse después en Supabase. Las entradas
de auditoría/importación se clasifican como históricas, no como pendientes
funcionales, salvo que exista evidencia de un efecto activo faltante.

## Consecuencias

- Se conserva la trazabilidad de producción y se evitan cambios destructivos.
- Las correcciones se pueden auditar, desplegar y reparar con otra migración.
- El número local y remoto puede seguir siendo distinto y requerir explicación.
- Una corrección no se puede “deshacer” borrando su historial; una reversión
  necesita otra migración compatible con los datos.
- Las instalaciones desde cero requieren una imagen local y herramientas que
  reproduzcan el esquema funcional; servicios auxiliares pueden necesitar una
  validación separada.

### Disparador de reevaluación (Review Trigger)

Reevaluar si una migración nueva no puede reproducirse en dos ejecuciones
limpias del entorno descartable, o si una discrepancia remota demuestra que un
contrato funcional activo no está representado por ningún archivo versionado.
