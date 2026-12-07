# Revisión de índices de producción — 2026-09-15

## Alcance

Se revisaron los avisos actuales del asesor de rendimiento de Supabase para
`<project-ref>` y las estadísticas de PostgreSQL, sin modificar ni
eliminar índices. La revisión distingue entre:

- índices informativos que el asesor considera no utilizados;
- índices primarios, únicos o parciales que protegen integridad e idempotencia;
- índices que sí aparecen en planes de consultas representativos.

## Resultado actual

El asesor reportó **9 avisos informativos** de índices no utilizados al
15/09/2026. `pg_stat_user_indexes` mostró además índices con `idx_scan = 0`,
pero varios de ellos son claves primarias o únicas y no son candidatos de
limpieza. Las tablas siguen en carga piloto:

| Tabla o conjunto | Filas aproximadas |
|---|---:|
| `dentistas` | 5 |
| `catalogo_servicios` | 1.480 |
| `cotizaciones_tracker` | 193 |
| `ai_usage_events` | 466 |
| `pagos` | 5 |
| `mercadopago_payment_intents` | 34 |
| `openai_usage_daily` | 161 |

Con estos volúmenes, un `Seq Scan` puede ser más barato que un índice correcto.
El tamaño observado de los índices candidatos fue de aproximadamente 16 kB por
índice; no existe una presión material de almacenamiento que justifique una
eliminación riesgosa.

## Avisos del asesor conservados

| Índice | Decisión | Motivo |
|---|---|---|
| `idx_cotizaciones_telegram_msg` | Conservar | Protege búsquedas por mensaje de Telegram y reconciliación de cotizaciones. |
| `idx_pagos_dentista_created` | Conservar | Soporta historial y KPIs por tenant y fecha cuando crezca el volumen comercial. |
| `idx_dentistas_rol_acceso` | Conservar | Protege la resolución de roles administrativos a medida que aumenten los tenants. |
| `idx_pagos_suscripcion_id` | Conservar | Soporta relaciones de pagos con suscripciones. |
| `idx_mp_payment_intents_dentista_created` | Conservar | Soporta historial de intenciones por tenant y fecha. |
| `idx_dentalink_audit_global_service_id` | Conservar | Mantiene la relación histórica con el catálogo global. |
| `idx_dentalink_audit_reviewed_by` | Conservar | Mantiene la trazabilidad del revisor histórico. |
| `idx_dentalink_audit_tenant_service_id` | Conservar | Mantiene la relación histórica con el servicio del tenant. |
| `idx_catalogo_servicios_aliases_service_tenant` | Conservar | Protege la relación servicio–tenant de aliases explícitos. |

Los índices `PRIMARY KEY`, `UNIQUE` y el índice parcial de idempotencia se
conservan aunque tengan cero lecturas: su función es imponer unicidad o evitar
duplicados, no acelerar una consulta de lectura.

## Evidencia de consultas

Las verificaciones anteriores confirmaron `Index Scan` en búsquedas por código
CDT, correlación de IA con cotizaciones, correlación de audio y extracción,
relación de intenciones con suscripciones y alcance de concesiones por tenant.
Las consultas de pagos por tenant y fecha y de roles administrativos usaron
`Seq Scan` con cinco filas, lo que es esperable en esta etapa.

## Decisión

No se ejecuta `DROP INDEX`. El asesor se trata como señal para medir, no como
una orden automática de limpieza. La migración de límites operativos tampoco
elimina índices ni altera pagos, catálogo o datos históricos.

## Disparador de reevaluación

Repetir la revisión cuando exista una ventana de carga real o cuando alguna
tabla operativa supere aproximadamente 10.000 filas. La siguiente revisión
debe comparar:

1. `EXPLAIN (ANALYZE, BUFFERS)` de las rutas activas;
2. `idx_scan`, latencia y buffers durante un período representativo;
3. costo de escritura y tamaño de cada índice;
4. protección de relaciones, unicidad e idempotencia.

Cualquier eliminación futura debe ser una migración forward-only, pasar
regresión de checkout, webhook, métricas y aislamiento por tenant, y conservar
un rollback operativo. No se elimina un índice solo para silenciar el asesor.
