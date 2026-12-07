# Reconciliación del historial de migraciones

**Estado:** reconciliación lógica cerrada de forma forward-only; el historial
remoto se conserva sin repararlo ni reescribirlo.

**Fecha de revalidación:** 15/09/2026 (`America/Lima`)

**Código de reconciliación:** captura documental sobre `origin/main` en
`6ad8fde766290b402dacb0a79f4fde3a109b68e`; las correcciones futuras seguirán
siendo migraciones nuevas y forward-only.
**Proyecto Supabase:** `<project-ref>`

## Objetivo

Separar una diferencia histórica de migraciones de una migración funcional
realmente pendiente, sin borrar, reparar ni reescribir el historial remoto y
sin volver a ejecutar datos históricos de Dentalink.

## Resultado verificado

| Fuente | Entradas/migraciones | Interpretación |
|---|---:|---|
| Checkout local revalidado | 56 archivos SQL | Bootstrap de esquema y cambios funcionales versionados |
| Supabase remoto revalidado | 119 entradas, 118 nombres lógicos únicos | Historial operativo completo; hay una entrada remota duplicada de `kpis_comerciales_dentobot` |
| Nombres lógicos presentes en ambos | 55 | El esquema funcional vigente está representado en ambos lados; algunos timestamps históricos difieren |
| Remotas sin archivo local | 63 | Todas son auditoría, revisión, importación o reconciliación de Dentalink |
| Locales sin entrada remota equivalente | 1 | `preparar_catalogo_oficial`: sus efectos de esquema ya existen remotamente; su timestamp original no pertenece a la línea remota |

La diferencia de 63 entradas no representa código funcional pendiente. Son
migraciones de datos históricos y decisiones administrativas sobre
`dentalink_catalog_audit`. El repositorio actual conserva la tabla y su
estructura, pero no intenta reproducir en una instalación nueva las filas
históricas de producción. La entrada remota repetida de
`kpis_comerciales_dentobot` no generó un segundo objeto: ambas ejecuciones
convergen en la misma definición de la RPC y no se agrega otra migración local
para ocultar esa duplicación histórica.

## Correcciones aplicadas

### Métricas de IA

La migración local antigua `fix_ai_usage_null_audio` no se aplicó literalmente
porque habría reemplazado límites posteriores del tenant administrador. Se
reemplazó por:

`20260913225353_reconcile_ai_usage_null_audio.sql`

Esta migración conserva los límites de 30 eventos/10 minutos y 200 eventos/día
para el administrador, el día calendario de `America/Lima` y los permisos
`service_role`; únicamente convierte `NULL` de caracteres y segundos de audio a
cero antes del `INSERT`. Se aplicó remotamente como la entrada
`20260913225353_reconcile_ai_usage_null_audio` y se verificó la definición final
de la función.

### Pago prepago duplicado

`20260911000000_fix_prepaid_duplicate_result.sql` se retiró de la cadena activa
local porque su corrección quedó incorporada en las migraciones posteriores del
ledger y del guard de intención única. La función remota final fue verificada
con la ruta de resultado `duplicado`, la referencia calificada a
`suscripciones.fecha_fin` y el rechazo de un segundo pago con otra referencia
para la misma intención.

### Preparación del catálogo

`20260821060329_preparar_catalogo_oficial.sql` se conserva porque forma parte
del bootstrap local: crea columnas e índices que las migraciones posteriores
utilizan. En remoto se verificaron esas columnas e índices en
`catalogo_servicios`; por eso no se fuerza una reparación de versión ni se
duplica la migración.

## Evidencia de esquema y datos operativos

- La ejecución descartable documentada del 14/09/2026 se realizó con Docker
  Desktop y aplicó el conjunto local disponible en ese momento. La captura
  vigente del 15/09/2026 contiene 56 archivos locales y llega hasta
  `20260915070129_operational_rate_limit_deny_policies`; no se ejecuta un
  `reset` contra producción.
- La consulta local posterior no encontró tablas de `public` sin RLS. Las cinco
  RPC críticas quedaron creadas como `SECURITY DEFINER` con `search_path`
  controlado, igual que la verificación remota.
- El servicio local de Storage se excluyó de esta ejecución porque la imagen
  disponible intenta aplicar una migración interna inexistente
  (`object-versioning-core`). Esto es una incompatibilidad de la imagen local,
  no un error de las migraciones del proyecto ni una evidencia sobre el
  Storage remoto. La migración de logos ahora omite el upsert si
  `storage.buckets` aún no existe durante el bootstrap; la configuración del
  bucket queda declarada en `supabase/config.toml` y el comportamiento remoto
  no cambia porque allí la tabla ya existe.
- El esquema remoto tiene RLS habilitado en las tablas sensibles verificadas,
  incluidas `dentistas`, `catalogo_servicios`, `cotizaciones_tracker`,
  `ai_usage_events`, `pagos`, `suscripciones`, `mercadopago_payment_intents`,
  `mercadopago_prepago_concesiones` y `dentalink_catalog_audit`.
- El catálogo remoto mantiene 245 servicios oficiales activos; la plantilla y
  los registros de tenant se siguen distinguiendo del catálogo operativo.
- La auditoría Dentalink remota conserva 273 filas administrativas, con 0
  pendientes, 90 aprobadas, 66 mapeadas y 117 rechazadas. Es evidencia
  histórica, no catálogo operativo.
- La consulta SQL remota de solo lectura del 14/09/2026 verificó que no hay
  tablas de `public` sin RLS y que las RPC críticas (`aplicar_pago_prepago`,
  `obtener_acceso_suscripcion`, las dos RPC de métricas y
  `registrar_uso_ia`) solo tienen `EXECUTE` para `service_role`.
- El asesor de seguridad de Supabase reportó un warning sobre protección de
  contraseñas filtradas deshabilitada. El asesor de rendimiento conserva nueve
  avisos informativos de índices sin uso; se dejan para revisión con carga real
  y `EXPLAIN`, no se eliminan como parte de esta reconciliación.
- El dump de esquema remoto se obtuvo en modo solo lectura en la verificación
  histórica. El comando `supabase db diff --linked` no se usa como evidencia
  final porque su base sombra no inicializó `storage.buckets` antes de una
  migración histórica de logos; no se alteró esa migración por un problema de
  la herramienta.

## Política a partir de ahora

- El historial remoto se conserva como fuente de verdad de producción.
- Las correcciones futuras serán migraciones nuevas, ordenadas y forward-only.
- No se usarán `migration repair`, borrado de filas de
  `supabase_migrations.schema_migrations` ni reescritura de timestamps para
  “limpiar” la diferencia histórica.
- Una auditoría debe clasificar las entradas Dentalink anteriores como
  histórico de datos, no como tareas funcionales pendientes.
- Una nueva migración solo se considera pendiente si no existe en remoto y su
  efecto aún no está aplicado; debe acompañarse de prueba local desde cero,
  aplicación remota controlada y verificación posterior.

## Historial remoto histórico conservado

Las 63 entradas remotas que no tienen archivo equivalente en el checkout son:

```text
20260831035248_dentalink_audit_inventory_20260831
20260831065412_dentalink_audit_decision_case_001
20260831065548_dentalink_audit_decision_case_002
20260831070649_dentalink_audit_case_002_canonical_name
20260831071027_dentalink_audit_decision_case_003
20260831194344_dentalink_audit_decision_case_004
20260831194609_dentalink_audit_decision_case_005
20260831194940_dentalink_audit_decisions_cases_006_010
20260831195204_dentalink_audit_decisions_cases_011_015
20260831200326_dentalink_audit_decisions_cases_016_020
20260831200522_dentalink_audit_decisions_cases_021_025
20260831202033_dentalink_audit_decisions_cases_028_030
20260831205217_dentalink_audit_decisions_cases_031_035
20260901045755_dentalink_audit_decision_case_036
20260901055800_dentalink_audit_decisions_cases_041_045
20260901060119_dentalink_audit_decisions_cases_046_050
20260901062555_dentalink_audit_decisions_cases_053_055
20260901063046_dentalink_audit_decisions_cases_058_060
20260901070140_dentalink_audit_decision_case_063
20260901194619_dentalink_audit_decisions_cases_066_069
20260901202917_dentalink_audit_decisions_cases_072_075
20260901205528_dentalink_audit_decisions_cases_076_079
20260901205953_review_dentalink_cases_81_83_85
20260901211137_review_dentalink_cases_86_90
20260901213037_review_dentalink_cases_91_95
20260901231244_review_dentalink_cases_96_100
20260901231533_review_dentalink_cases_101_102
20260901235048_review_dentalink_case_110
20260901235310_review_dentalink_cases_111_115
20260902004703_review_dentalink_cases_116_120
20260902015249_review_dentalink_cases_121_125
20260902015509_review_dentalink_cases_126_130
20260902015825_review_dentalink_cases_131_135
20260902021350_review_dentalink_cases_132_136_140
20260902021546_review_dentalink_cases_141_145
20260902021758_review_dentalink_cases_146_150
20260902022741_review_dentalink_cases_151_155
20260902023031_review_dentalink_cases_156_160
20260902023706_review_dentalink_cases_161_165
20260902024024_review_dentalink_cases_166_170
20260902024147_review_dentalink_cases_171_175
20260902024403_review_dentalink_cases_176_180
20260902024511_review_dentalink_cases_181_185
20260902024725_review_dentalink_cases_186_190
20260902024910_review_dentalink_cases_191_195
20260902033220_review_dentalink_cases_196_200
20260902033711_review_dentalink_cases_201_205
20260902034410_review_dentalink_cases_206_210
20260902040807_review_dentalink_cases_211_220
20260902041053_review_dentalink_cases_221_230
20260902041327_review_dentalink_cases_231_240
20260902042959_review_dentalink_cases_241_250
20260902043323_review_dentalink_cases_251_260
20260902043621_review_dentalink_cases_261_270
20260902070539_review_dentalink_cases_272_273
20260902190419_close_dentalink_review_cases_01_20
20260902191052_close_dentalink_pending_01_10_remaining
20260902191302_close_remaining_dentalink_pending
20260903025009_import_dentalink_canary_global_3_active
20260903025044_import_dentalink_canary_tenants_3_active
20260903051507_import_remaining_dentalink_approved_active
20260903051621_reconcile_control_marpe_audit_status
20260903051729_reconcile_control_marpe_by_source_name
```

Este inventario no es una invitación a copiar esas migraciones al checkout:
representa una línea histórica de datos que ya existe en el entorno remoto y
que no debe volver a ejecutarse sobre otros tenants.
