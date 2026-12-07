# 0001. Modelo comercial: pases prepago de pago único
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

DentoBot necesita monetizar el acceso a cotizaciones sin introducir desde el
primer lanzamiento débitos recurrentes ni almacenamiento de tarjetas. El
producto todavía valida su propuesta de valor y debe mantener trazabilidad
clara entre una compra, una intención interna y el acceso concedido.

La decisión se tomó durante el MVP, con un equipo pequeño, tiempo de entrega y
presupuesto operativo limitados. El backend corre en Edge Functions y ya
depende de Mercado Pago Checkout Pro y Preference API; incorporar tokenización,
gestión de consentimientos recurrentes y conciliación de débitos habría añadido
dependencias y superficie operativa antes de tener volumen que lo justificara.
Además, el producto no necesitaba cobrar automáticamente para validar la
compra de pases.

Se evaluaron mantener el flujo recurrente con `/preapproval`, implementar
tokenización para cobros automáticos o usar Checkout Pro con pagos únicos. La
tercera alternativa reduce obligaciones operativas y mantiene el consentimiento
de cada renovación explícito.

## Decisión

Usar Mercado Pago Checkout Pro y Preference API para pases de acceso prepago de
pago único, con renovación manual. Los planes activos son `pass_1m`,
`pass_3m`, `pass_6m` y `pass_1y`. Las rutas recurrentes históricas se conservan
solo para compatibilidad controlada y responden `410 GONE`; no se inicia
`/preapproval` para nuevas operaciones.

## Consecuencias

- Se evita la complejidad y el riesgo de débitos recurrentes durante el piloto.
- La aprobación depende de un pago verificado y de un webhook firmado.
- La renovación requiere una acción manual del usuario y puede reducir la
  continuidad comercial.
- Las referencias a suscripciones recurrentes permanecen como legado y pueden
  confundir auditorías si no se clasifican.

### Disparador de reevaluación (Review Trigger)

Reevaluar esta decisión si, durante dos ciclos consecutivos, al menos el 25 %
de los pases que vencen no se renuevan por depender de la acción manual, o si
el producto alcanza 100 o más tenants comerciales activos y la continuidad de
acceso pasa a ser un requisito de negocio explícito.
