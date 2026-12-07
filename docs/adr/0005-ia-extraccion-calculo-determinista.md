# 0005. IA para extracción y código para dinero
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

La IA es adecuada para interpretar notas de voz y texto clínico informal, pero
una respuesta probabilística no debe ser la autoridad de precios. El precio
debe poder reproducirse, auditarse y compararse aunque cambie el modelo o la
redacción de entrada.

En el momento de la decisión, el procesamiento debía ejecutarse dentro de
Supabase Edge Functions, con el límite de memoria de la plataforma y sin
dependencias pesadas o un motor de cálculo externo. El MVP también tenía
presupuesto de operación acotado y necesitaba cambiar o probar el proveedor de
IA sin modificar las reglas financieras ni almacenar más datos clínicos de los
necesarios.

Se evaluó permitir que el modelo devolviera directamente precios y totales,
calcular todo en el cliente o limitar la IA a entidades clínicas y dejar el
cálculo al backend. La tercera alternativa mantiene la separación entre
interpretación y reglas financieras.

## Decisión

La IA extrae entidades clínicas estructuradas. No calcula precios, subtotales,
descuentos finales ni totales. El backend vuelve a consultar el catálogo
completo del tenant y ejecuta el cálculo determinista con las reglas monetarias
del proyecto.

## Consecuencias

- Los importes son reproducibles y no dependen de una respuesta generativa.
- Se puede cambiar o auditar el proveedor de IA sin cederle autoridad
  financiera.
- Las respuestas clínicas requieren validación de esquema antes del cálculo.
- El backend debe mantener catálogo, normalización y redondeo coherentes.
- La extracción puede requerir aclaraciones cuando el texto no identifica un
  procedimiento de forma segura.

### Disparador de reevaluación (Review Trigger)

Reevaluar si más del 1 % de las últimas 1.000 extracciones válidas termina en
`OPENAI_EXTRACTION_INVALID_SCHEMA` o si una prueba de reconciliación detecta
siquiera una diferencia entre el importe determinista y el importe usado para
conceder acceso; cualquiera de las dos señales exige revisar el contrato de
extracción y sus validaciones.
