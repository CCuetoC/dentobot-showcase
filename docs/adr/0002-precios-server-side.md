# 0002. Precios resueltos en el servidor
- **Fecha:** 2026-09-13
- **Estado:** Aceptado

## Contexto

La Mini App se ejecuta en un navegador y cualquier valor enviado por ella puede
ser manipulado. Si el cliente pudiera enviar monto, días, moneda o tenant, una
preferencia de Mercado Pago podría crearse con condiciones distintas a las
autorizadas por el producto.

En el MVP no había un servicio de precios independiente ni presupuesto para
mantener una segunda fuente de autoridad comercial. La Mini App, las Edge
Functions y Mercado Pago eran las dependencias ya disponibles, por lo que la
solución debía funcionar con una consulta server-side sencilla y con poca
latencia, incluso en el entorno de recursos limitados de Supabase.

Se evaluó aceptar todos los datos comerciales desde el navegador por
simplicidad, enviar el plan completo para reducir consultas o enviar solo un
identificador y resolver el resto en el backend. La última alternativa es la
única que conserva la autoridad comercial en el servidor.

## Decisión

La Mini App envía únicamente `plan_id`. El backend determina el tenant, monto,
días y moneda PEN a partir de configuración server-side. Los cuatro precios
vigentes son S/99, S/274, S/524 y S/999.

## Consecuencias

- El cliente no puede alterar directamente el precio o la duración.
- Las pruebas y cambios comerciales requieren configuración server-side,
  preferiblemente temporal, tenant-scoped y con expiración.
- El frontend necesita conocer solo los identificadores y la presentación del
  plan, no la lógica de autoridad.
- Un cambio de precio requiere actualizar y verificar la configuración del
  backend y sus pruebas.

### Disparador de reevaluación (Review Trigger)

Reevaluar si el producto opera en dos o más países o monedas, o si el catálogo
comercial supera 20 planes activos y requiere cambios de precio más de una vez
por día; cualquiera de esas condiciones podría justificar un servicio o una
fuente de configuración comercial más especializada.
