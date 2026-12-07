ALTER TABLE public.pagos
  ADD COLUMN IF NOT EXISTS intencion_pago_id UUID REFERENCES public.mercadopago_payment_intents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS plan_id TEXT,
  ADD COLUMN IF NOT EXISTS dias_pase INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pagos_intencion_pago
  ON public.pagos(intencion_pago_id)
  WHERE intencion_pago_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.aplicar_pago_prepago(
  p_intencion_id UUID,
  p_payment_id TEXT,
  p_event_id TEXT,
  p_amount NUMERIC,
  p_currency TEXT,
  p_method TEXT DEFAULT 'tarjeta'
)
RETURNS TABLE(resultado TEXT, fecha_fin TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_intent public.mercadopago_payment_intents%ROWTYPE;
  v_subscription public.suscripciones%ROWTYPE;
  v_payment_id UUID;
  v_new_end TIMESTAMPTZ;
  v_method TEXT := CASE WHEN p_method = 'yape' THEN 'yape' ELSE 'tarjeta' END;
BEGIN
  IF p_payment_id IS NULL OR p_amount IS NULL OR p_currency IS NULL THEN
    RETURN QUERY SELECT 'rechazado', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT * INTO v_intent
  FROM public.mercadopago_payment_intents
  WHERE id = p_intencion_id
  FOR UPDATE;
  IF v_intent.id IS NULL THEN
    RETURN QUERY SELECT 'rechazado', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_intent.payment_id = p_payment_id OR EXISTS (
    SELECT 1 FROM public.pagos WHERE proveedor = 'mercado_pago' AND proveedor_pago_id = p_payment_id
  ) THEN
    RETURN QUERY SELECT 'duplicado', (SELECT fecha_fin FROM public.suscripciones WHERE id = v_intent.suscripcion_id);
    RETURN;
  END IF;

  IF v_intent.estado NOT IN ('pendiente', 'aprobado')
    OR round(p_amount::numeric, 2) <> round(v_intent.monto::numeric, 2)
    OR p_currency <> v_intent.moneda THEN
    RETURN QUERY SELECT 'rechazado', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT * INTO v_subscription
  FROM public.suscripciones
  WHERE id = v_intent.suscripcion_id AND dentista_id = v_intent.dentista_id
  FOR UPDATE;
  IF v_subscription.id IS NULL THEN
    RETURN QUERY SELECT 'rechazado', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  INSERT INTO public.pagos (
    dentista_id, suscripcion_id, intencion_pago_id, proveedor, proveedor_pago_id,
    proveedor_evento_id, metodo, periodo, plan_id, dias_pase, monto, moneda, estado, metadata
  ) VALUES (
    v_intent.dentista_id, v_intent.suscripcion_id, v_intent.id, 'mercado_pago', p_payment_id,
    p_event_id, v_method, NULL, v_intent.plan_id, v_intent.dias_pase,
    v_intent.monto, v_intent.moneda, 'aprobado', jsonb_build_object('source', 'prepaid_preference')
  ) RETURNING id INTO v_payment_id;

  v_new_end := GREATEST(now(), COALESCE(v_subscription.fecha_fin, now())) + make_interval(days => v_intent.dias_pase);
  IF v_subscription.estado <> 'exenta' THEN
    UPDATE public.suscripciones
    SET estado = 'activa', fecha_fin = v_new_end, proveedor = 'mercado_pago', periodo = NULL
    WHERE id = v_subscription.id;
  ELSE
    v_new_end := v_subscription.fecha_fin;
  END IF;

  UPDATE public.mercadopago_payment_intents
  SET estado = 'aprobado', payment_id = p_payment_id,
      metadata = metadata || jsonb_build_object('provider_event_id', p_event_id)
  WHERE id = v_intent.id;

  RETURN QUERY SELECT 'aplicado', v_new_end;
EXCEPTION WHEN unique_violation THEN
  RETURN QUERY SELECT 'duplicado', (SELECT fecha_fin FROM public.suscripciones WHERE id = v_intent.suscripcion_id);
END;
$$;

REVOKE ALL ON FUNCTION public.aplicar_pago_prepago(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aplicar_pago_prepago(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) TO service_role;
