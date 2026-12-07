# 0011. Instrumentación y dashboard administrativo
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

El proyecto ya registra métricas de IA, pero eso no significa que exista una
RPC comercial completa ni un dashboard operativo. Construir una interfaz antes
de definir las métricas podría mezclar cuentas exentas con clientes, confundir
los baselines del catálogo o exponer tablas sensibles.

En el MVP el equipo necesitaba obtener señales comerciales sin contratar otra
plataforma de analítica ni exponer la base de Supabase al navegador. La
infraestructura disponible era una RPC server-side y una futura aplicación web
en Vercel; el tiempo y presupuesto disponibles favorecían una primera versión
de solo lectura, con agregados y filtros acotados, antes que un panel
administrativo con mutaciones.

Se evaluó poner métricas directamente en la Mini App del dentista, consultar
tablas sensibles desde el navegador o crear primero una RPC administrativa y
después una aplicación web separada. Se eligió instrumentar y exponer solo
agregados desde servidor.

## Decisión

Las métricas comerciales se definirán en una RPC administrativa de lectura,
usando columnas reales, fechas de Lima, pagos aprobados en PEN y separación
entre `rol_acceso` y `suscripciones.estado`. El dashboard futuro será una
aplicación web separada en Vercel, con identidad y rol administrativo validados
por el backend. El navegador nunca recibirá `service_role` ni accederá
directamente a tablas sensibles. El costo de IA visible será únicamente el
importe real devuelto por `GET /v1/organization/costs` de OpenAI. No se
calculará costo con tokens; si no existe una sincronización de Costs para el
período, el valor será `No disponible`. Los tokens se mostrarán como
telemetría administrativa agregada por tenant, sin convertirlos en costos.

La RPC comercial ya quedó implementada y validada como componente server-side de
solo lectura. El dashboard web separado está publicado en Vercel en
`https://panel.example.com/admin` y consume la Edge Function
`admin-metrics`. La identidad administrativa usa Google mediante Supabase Auth;
el redirect, CORS, el rol administrativo y la carga de métricas fueron
validados el 14/09/2026. `/center` y `/dentist` quedan reservadas para fases
posteriores y no forman parte de esta primera versión.

## Consecuencias

- Se reduce la superficie de exposición y se evita incluir pacientes, audios o
  textos clínicos en el panel.
- Las métricas pueden evolucionar detrás de un contrato agregado estable.
- La visibilidad comercial agregada llega mediante una RPC; la interfaz web se
  mantiene separada en Vercel y el navegador solo recibe datos agregados.
- El costo de OpenAI es una métrica financiera global proveniente de Costs API;
  no se presenta una estimación por tokens ni una atribución artificial por
  tenant.
- La telemetría de tokens se conserva para diagnóstico y control operativo y se
  muestra agregada por tenant; permanece separada del costo financiero real.
- Las métricas de contribución deben etiquetarse como parciales, no como margen
  neto.
- La primera versión del dashboard será de solo lectura; no modificará precios,
  tenants, catálogos ni reembolsos.

### Disparador de reevaluación (Review Trigger)

Reevaluar si una consulta de métricas supera 2 segundos de p95 en 100
ejecuciones consecutivas, o si el panel requiere una operación de escritura
(por ejemplo, reembolso o cambio de acceso) para cumplir un proceso operativo;
esas condiciones exigen revisar el contrato de la RPC, el modelo de identidad y
la separación entre lectura y administración.
