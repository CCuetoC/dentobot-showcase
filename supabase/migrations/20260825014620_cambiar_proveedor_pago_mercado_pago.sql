ALTER TABLE public.suscripciones
  DROP CONSTRAINT IF EXISTS suscripciones_proveedor_check;

ALTER TABLE public.suscripciones
  ADD CONSTRAINT suscripciones_proveedor_check
  CHECK (proveedor IS NULL OR proveedor IN ('mercado_pago'));

ALTER TABLE public.pagos
  DROP CONSTRAINT IF EXISTS pagos_proveedor_check;

ALTER TABLE public.pagos
  ADD CONSTRAINT pagos_proveedor_check
  CHECK (proveedor IN ('mercado_pago'));

COMMENT ON COLUMN public.suscripciones.proveedor IS
  'Proveedor de suscripción: Mercado Pago Perú.';

COMMENT ON COLUMN public.pagos.proveedor IS
  'Proveedor de pago: Mercado Pago Perú.';
