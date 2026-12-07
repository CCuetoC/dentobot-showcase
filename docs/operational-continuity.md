# Continuidad operativa y exportación por tenant

**Estado:** vigente para el MVP · **Fecha:** 2026-09-15 (`America/Lima`)

Este documento cierra el procedimiento operativo de exportación, backup,
restore e incidentes sin activar purgas automáticas. No convierte el panel en
una herramienta de SQL ni expone `service_role` al navegador.

## Exportación controlada

Existe un exportador manual para soporte o solicitud autorizada:

```text
scripts/export_tenant_data.ts <DENTISTA_UUID> --output <RUTA_ABSOLUTA_FUERA_DEL_REPOSITORIO>
```

El script:

- exige un UUID de tenant y una ruta de salida explícita;
- usa `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` únicamente en el proceso
  local del operador;
- consulta solo filas del tenant indicado;
- incluye perfil, suscripción, catálogo, aliases, cotizaciones, métricas de IA,
  pagos, intenciones y concesiones necesarias para continuidad;
- selecciona columnas explícitas y elimina claves que parezcan secretos,
  credenciales o tokens antes de escribir el archivo;
- no consulta `auth.users`, no exporta archivos de Storage y no imprime datos
  clínicos ni financieros en la consola;
- escribe el JSON fuera del repositorio para evitar que termine en Git.

El archivo resultante debe cifrarse o almacenarse en un destino controlado,
registrar quién autorizó la exportación y eliminarse según la política vigente.
Este exportador no elimina filas y no se ejecuta desde cron, CI ni el dashboard.

## Backup y restore

Antes de una migración de esquema en producción:

1. verificar `origin/main`, el SHA desplegado y el nombre del proyecto remoto;
2. generar un dump controlado del esquema público con `supabase db dump
   --linked --schema public --file <ruta-segura>`;
3. confirmar que el backup no contenga secretos ni archivos de Storage;
4. aplicar la migración forward-only;
5. comprobar `supabase migration list`, RLS, privilegios de RPC y los asesores
   de Supabase.

El restore drill local quedó validado el 15/09/2026 en una base descartable:
se recreó el esquema desde las migraciones, se verificó RLS y las RPC críticas,
se leyeron datos sintéticos y se eliminó el entorno. No se usaron datos
clínicos, pagos reales ni secretos. Storage, Realtime, Vector y Logflare no
formaron parte de ese drill porque no son necesarios para validar el esquema
de negocio.

Un restore de producción requiere una ventana operativa y confirmación del
propietario del proyecto. No se ejecuta `supabase db reset --linked` en
producción: ese comando es destructivo.

## Respuesta a incidentes

### Fallo antes de un pago real

- detener nuevas preferencias o despliegues afectados;
- conservar logs estructurados, intenciones y eventos;
- promover el último despliegue validado;
- repetir pruebas de checkout, webhook e idempotencia.

### Fallo después de un pago real

- detener nuevos cobros;
- no borrar pagos, intenciones, concesiones ni eventos;
- conservar el identificador del pago y la trazabilidad del webhook;
- corregir mediante migración forward-only o reversión de código;
- revalidar que el tenant correcto recibió el acceso y que no hubo duplicación.

### Fallo de migración

- no editar ni borrar `schema_migrations` remoto;
- no ejecutar una migración histórica otra vez;
- registrar el error y preparar una migración correctiva nueva;
- repetir el restore drill local antes de aplicar la corrección.

## Evidencia de cierre técnico

La verificación reproducible quedó registrada el 15/09/2026: GitHub Actions
ejecutó el run `34940230013` sobre `789496a`, arrancó el stack descartable,
reprodujo las migraciones desde cero, pasó `supabase db lint --local` y detuvo
los servicios con éxito. La función `mini-app-api` quedó activa en Supabase en
la versión 95. El smoke funcional de Telegram posterior al despliegue fue
ejecutado manualmente y confirmado como `PASS` por el propietario del proyecto
el 15/09/2026.

## Límites de esta fase

La exportación sigue siendo una operación administrativa, no una función
autoservicio para dentistas. La purga automática continúa deshabilitada hasta
que exista una política legal y de producto, una copia verificable y un flujo
de eliminación con alcance por tenant.
