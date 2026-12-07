# Política técnica de ciclo de vida de datos

**Estado:** vigente para el MVP, sin purga automática

**Fecha:** 2026-09-15 (`America/Lima`)

Esta es una política técnica de operación, no una certificación legal. Su
objetivo es evitar que una auditoría confunda la existencia de datos históricos
con una autorización para borrarlos.

## Regla general

Mientras el producto no tenga un flujo explícito de exportación y eliminación
por tenant, no se ejecutarán jobs, cron ni migraciones destructivas para purgar
datos. Una futura eliminación deberá tener alcance exacto, respaldo verificable,
aprobación del propietario y una migración forward-only o un procedimiento
reversible.

## Clasificación y tratamiento

| Clase | Ejemplos | Tratamiento actual |
|---|---|---|
| Comercial y financiero | `pagos`, `mercadopago_payment_intents`, concesiones, suscripciones | Conservar para trazabilidad; no purgar automáticamente. |
| Idempotencia y auditoría | `telegram_webhook_updates`, eventos de webhook, estados de entrega | Conservar mientras pueda existir una reentrega o reconciliación; no purgar automáticamente. |
| Clínico-operativo | `cotizaciones_tracker`, historial de cotizaciones y PDFs entregados | Conservar mientras la cuenta exista; revisar una política de exportación/eliminación antes de definir vencimiento. |
| Métricas técnicas | `ai_usage_events`, agregados de uso y costos | Conservar para tendencias y auditoría; cualquier reducción futura debe preservar agregados y no incluir texto clínico. |
| Histórico administrativo | `dentalink_catalog_audit` y migraciones históricas remotas | Conservar como histórico; no copiar ni volver a ejecutar sobre otros tenants. |

## Exportación

La exportación por tenant no forma parte de la interfaz del producto. Ya existe
un procedimiento administrativo explícito en
[`docs/operational-continuity.md`](operational-continuity.md) y el script
`scripts/export_tenant_data.ts`. Requiere un UUID, una ruta absoluta fuera del
repositorio y credenciales server-side; selecciona columnas explícitas,
redacta claves sensibles y nunca acepta un tenant desde el navegador. No
incluye `auth.users` ni archivos de Storage.

## Purga

La purga está deshabilitada. No existe una tarea programada que elimine filas,
PDFs, pagos, intenciones, eventos o registros de auditoría. El borrado manual
de mensajes de prueba tampoco forma parte del procedimiento automático.

Se reevaluará esta decisión si ocurre cualquiera de estas condiciones:

- existe una solicitud de producto para eliminar los datos de un tenant;
- el almacenamiento o costo medido supera el presupuesto operativo aprobado;
- se implementa un exportador verificable que permita conservar una copia antes
  de eliminar.

## Restore drill

El restore drill debe ejecutarse sobre una rama o base local descartable, nunca
sobre producción. Debe demostrar: restauración del esquema, aplicación de las
migraciones hasta el SHA documentado, verificación de RLS/RPC, lectura de datos
sintéticos y eliminación de la rama de prueba. No se deben utilizar datos
clínicos, pagos reales ni secretos.

El drill local quedó validado el 15/09/2026 sobre un entorno descartable. Se
detuvo y reconstruyó únicamente el proyecto local con `supabase stop
--project-id <project-ref> --no-backup --yes` y se aplicaron las
migraciones con Docker mediante `supabase start --exclude
realtime,vector,logflare --ignore-health-check`. No se usaron datos clínicos,
pagos reales ni secretos.

La evidencia del drill fue:

- `supabase migration list --local`: todas las migraciones locales coincidieron
  con las remotas hasta `20260915070129`, incluida la reconciliación de los
  límites operativos;
- `supabase db lint --local`: `No schema errors found`;
- RLS activo (`relrowsecurity = true`) en `dentistas`, `catalogo_servicios` y
  `cotizaciones_tracker`, sin habilitar `FORCE ROW LEVEL SECURITY`;
- políticas `ALL` para `anon` y `authenticated` en esas tres tablas;
- las RPC de acceso, emisión y métricas verificadas solo con `EXECUTE` para
  `service_role`;
- lectura exitosa de una fila temporal sintética, eliminada al detener el
  entorno local.

El arranque de servicios auxiliares no forma parte del criterio de este drill.
Durante la prueba Storage local reportó una migración de
`object-versioning-core` ausente y se excluyeron Realtime, Vector y Logflare;
la base, las migraciones, RLS y RPC quedaron verificadas. Si en el futuro se
necesita probar Storage o Realtime localmente, se hará una validación separada
con versiones compatibles del CLI y las imágenes.
