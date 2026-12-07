# 0012. Cambios pequeños, reversibles y sin sobreoptimización
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

DentoBot es un SaaS pequeño basado en Edge Functions, una Mini App y Supabase.
Una reescritura o la introducción simultánea de microservicios, colas,
automatizaciones y cambios de proveedor aumentaría la superficie de fallo antes
de que el producto necesite esa escala.

La decisión se tomó durante la validación del MVP, con un equipo reducido,
presupuesto de infraestructura limitado y varias dependencias compartidas entre
Telegram, IA, PDF, pagos y Supabase. No había evidencia de volumen que
justificara operar microservicios, colas generales o una plataforma de
observabilidad separada; por eso cada cambio debía poder probarse y revertirse
sin bloquear el resto del producto.

Se evaluó reescribir componentes completos, separar el sistema en
microservicios, automatizar la recuperación de sesión o acumular varias mejoras
en un único release. Se eligió trabajar por fases, con un cambio acotado,
pruebas propias, despliegue independiente y rollback definido.

## Decisión

Cada cambio debe ser pequeño, modular, reversible y verificable. No se agregan
microservicios, colas generales, reinicio automático, cobros recurrentes,
migración a ESM ni reescrituras para resolver una sola auditoría o un caso
aislado. Se priorizan aislamiento por tenant, idempotencia, seguridad, precios
server-side y trazabilidad.

## Consecuencias

- Los releases tienen diffs y rollbacks más fáciles de revisar.
- Se reduce el riesgo de romper simultáneamente bot, IA, PDF, pagos y frontend.
- La entrega de funcionalidades grandes puede ser más lenta porque requiere
  varias fases y validaciones.
- Las decisiones futuras deben justificar cualquier nueva capa por una necesidad
  real de producto, seguridad o escala.

### Disparador de reevaluación (Review Trigger)

Reevaluar si el sistema alcanza 100 tenants comerciales activos o 10.000
cotizaciones mensuales, o si el mismo componente requiere tres o más rollbacks
en 30 días; cualquiera de esas señales indicaría que el tamaño o la tasa de
fallos ya puede justificar una nueva frontera operativa.
