# 0020. Observabilidad dual: Sentry para errores y Langfuse para IA
- **Fecha:** 2026-09-19
- **Estado:** Aceptado

## Contexto

DentoBot necesita detectar errores de sus cuatro Edge Functions y medir la
latencia, el estado y los tokens reportados por las llamadas de IA. El sistema
corre en Deno/Supabase Edge con recursos acotados y maneja audio, prompts y
respuestas clínicas que no deben salir a plataformas externas. El dashboard ya
usa OpenAI Costs API como fuente del costo real y `ai_usage_events` como fuente
operativa de tokens por tenant; esas fuentes no deben ser reemplazadas por una
herramienta de trazas.

Durante el MVP no hay presupuesto ni evidencia de volumen que justifique un
colector OpenTelemetry separado, una cola de telemetría o instrumentar el
frontend completo. Además, el SDK de Langfuse documentado para Node no es la
opción adecuada para el runtime Edge de Deno y la compatibilidad del SDK de
Sentry para Deno debe mantenerse alineada con la versión de Deno fijada por CI.
Se evaluó integrar automáticamente el proveedor de IA, pero esa alternativa
puede capturar prompts y respuestas completas.

## Decisión

Se adopta una observabilidad dual y explícita:

- Sentry captura manualmente errores sanitizados de `telegram-bot`,
  `mini-app-api`, `mercadopago-webhook` y `admin-metrics`.
- Langfuse Cloud US recibe spans OTLP/HTTP únicamente para transcripción,
  extracción y corrección clínica. El payload contiene modelo, operación,
  duración, estado, tokens, `request_id` seguro y referencias
  pseudonimizadas; no contiene audio, prompts, respuestas, nombres,
  procedimientos libres, pacientes ni cotizaciones.
- La implementación es fail-open, tiene timeout propio y se controla por
  variables de entorno. Sentry permanece sin efecto si no hay DSN y Langfuse
  inicia desactivado con `LANGFUSE_ENABLED=false`.
- No se usa captura automática de PII, `setUser`, captura de consola ni
  tracing de rendimiento en la primera versión. No se crean endpoints, tablas
  ni migraciones.
- OpenAI Costs API continúa siendo la fuente única del costo real mostrado en
  el dashboard y `ai_usage_events` conserva los tokens por tenant. Langfuse no
  calcula costos ni modifica el flujo de IA, pagos, PDF o Telegram.

## Consecuencias

- Se obtiene visibilidad centralizada de errores y de latencia/uso de IA sin
  incorporar un servicio de coordinación ni bloquear operaciones comerciales.
- Las trazas comparten correlación pseudonimizada con el flujo existente, lo
  que facilita investigar una operación sin exponer el tenant original.
- La instrumentación agrega pequeñas llamadas de red best-effort y requiere
  revisar retención, permisos y configuración de secretos en los proveedores.
- La ausencia deliberada de prompts y respuestas limita el diagnóstico del
  contenido clínico; ese contenido se debe investigar con los registros
  internos autorizados y los códigos técnicos.
- El reporter OTLP HTTP y el Envelope de Sentry son una capa propia que deberá
  mantenerse si las APIs de los proveedores cambian.

### Disparador de reevaluación (Review Trigger)

Reevaluar si la telemetría añade más de 750 ms p95 a una operación, si supera
el 1 % de errores del flujo por fallos de observabilidad, si el volumen de
spans supera 100.000 por día o si una auditoría de privacidad detecta datos no
allowlisted en cualquiera de los proveedores.
