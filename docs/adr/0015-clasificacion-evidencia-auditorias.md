# 0015. Clasificación de evidencia en auditorías
- **Fecha:** 2026-09-15
- **Estado:** Aceptado

## Contexto

DentoBot evoluciona mediante commits, migraciones y despliegues separados. El
estado que observa una auditoría puede no coincidir con el checkout local: una
Edge Function puede tener otra versión, Supabase puede conservar migraciones
históricas y un informe puede haber sido escrito contra un SHA anterior. En un
equipo pequeño, con tiempo y presupuesto limitados, no es viable tratar cada
hipótesis estática como un incidente de producción ni rehacer el sistema para
responder a una auditoría sin evidencia.

Se evaluó marcar automáticamente como P0 cualquier desviación potencial,
descartar informes sin verificar o mantener una única lista que mezclara
defectos, riesgos y decisiones históricas. La primera opción genera trabajo y
alarmas falsas; la segunda puede ocultar problemas reales; la tercera impide
priorizar con rigor.

## Decisión

Cada hallazgo se clasificará como:

- **defecto potencial:** una condición observada en código o documentación que
  aún no demuestra impacto en el entorno;
- **incidente comprobado:** impacto reproducible en un entorno identificado,
  con evidencia del SHA, despliegue, datos o prueba correspondiente;
- **riesgo condicionado:** problema que solo aplica si se cumple una condición
  medible todavía no observada;
- **histórico/legacy:** elemento conservado por compatibilidad o trazabilidad
  que no forma parte del contrato activo;
- **propuesto:** mejora aceptada para evaluar, pero todavía no implementada.

Un P0 requiere evidencia de impacto crítico, alcance y reproducibilidad; una
hipótesis estática sin impacto demostrado no se elevará automáticamente a P0.
Todo informe debe registrar repositorio, rama, SHA verificable, fecha/hora en
`America/Lima`, estado del worktree y, cuando corresponda, versiones remotas,
migración máxima y resultado de CI/smoke. El ADR aporta contexto, pero nunca
autoriza ignorar evidencia nueva del código o del entorno.

## Consecuencias

- Las auditorías son comparables y sus prioridades se pueden defender con
  evidencia.
- Se reducen falsos P0 y se evita repetir como pendiente una decisión ya
  cerrada bajo las mismas condiciones.
- Los riesgos reales siguen visibles porque una decisión documentada no
  sustituye la verificación de runtime.
- Registrar SHA y entorno añade trabajo al inicio de cada auditoría.
- Un informe sin evidencia suficiente puede quedar temporalmente como riesgo o
  hipótesis y requerir una revalidación antes de corregirse.

### Disparador de reevaluación (Review Trigger)

Reevaluar si dos auditorías consecutivas no pueden verificar SHA/entorno, o si
un hallazgo clasificado como riesgo condicionado produce un incidente
reproducible en producción; cualquiera de esas condiciones exige ajustar el
protocolo o elevar la prioridad con evidencia nueva.
