# 0008. Reinicio manual de sesión en Telegram
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

El panel se abre desde Telegram con un token de sesión. Cuando ese token vence,
el usuario necesita una forma clara de obtener una sesión nueva. Cerrar y abrir
automáticamente el panel, enviar `/start` sin intervención o rotar tokens en un
bucle podría ocultar el problema y producir estados difíciles de diagnosticar.

La decisión se tomó con una Mini App servida desde Telegram y un backend
serverless sin una cola de sesiones ni un orquestador de reintentos. El tiempo
de implementación y el presupuesto operativo del MVP no justificaban añadir
automatización de cierre, reapertura y rotación, especialmente mientras el
flujo debía seguir siendo observable desde un chat y con dos botones claros.

Se evaluó renovar automáticamente, usar `sendData` o una reapertura automática,
o pedir una acción explícita al usuario. La acción manual es más sencilla,
trazable y suficiente para la expiración prevista.

## Decisión

El botón `🔄 Reiniciar DentoBot` genera una bienvenida nueva y un `panel_token`
nuevo. Si la Mini App recibe `401`, muestra una tarjeta visible, bloquea sus
controles y solicita reiniciar el bot y abrir nuevamente el panel. Los errores
de red o `5xx` permiten un solo reintento y luego una acción manual.

## Consecuencias

- El usuario entiende cómo recuperar una sesión vencida.
- Se evita introducir automatizaciones que puedan crear bucles o duplicados.
- La recuperación exige una acción adicional del usuario.
- La vigencia del token y la autenticación no se modifican para resolver un
  problema de presentación.

### Disparador de reevaluación (Review Trigger)

Reevaluar si al menos el 5 % de las aperturas válidas del panel devuelve `401`
durante 30 días, o si se registran 10 o más tickets de recuperación manual en
un mes; esas métricas indicarían que la acción manual dejó de ser suficiente o
que existe un problema de emisión/validación del token.
