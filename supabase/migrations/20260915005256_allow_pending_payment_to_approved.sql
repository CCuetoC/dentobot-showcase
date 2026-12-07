-- Permite que una intención pendiente, cuyo webhook ya registró el payment_id,
-- pase a aprobado con ese mismo identificador. La aplicación sigue siendo
-- idempotente para pagos aprobados y rechaza otro payment_id para la misma
-- intención.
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
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent public.mercadopago_payment_intents%ROWTYPE;
  v_subscription public.suscripciones%ROWTYPE;
  v_payment_id UUID;
  v_new_end TIMESTAMPTZ;
  v_grant_start TIMESTAMPTZ;
  v_grant_end TIMESTAMPTZ;
  v_grant_state TEXT;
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

  -- Una intención aprobada solo acepta el reenvío del mismo pago. Un pago
  -- diferente no puede reutilizar la misma intención.
  IF v_intent.estado = 'aprobado' THEN
    IF v_intent.payment_id = p_payment_id THEN
      RETURN QUERY
        SELECT 'duplicado', s.fecha_fin
        FROM public.suscripciones AS s
        WHERE s.id = v_intent.suscripcion_id;
    ELSE
      RETURN QUERY SELECT 'rechazado', NULL::TIMESTAMPTZ;
    END IF;
    RETURN;
  END IF;

  -- Un evento pendiente puede haber guardado el mismo payment_id. Ese caso
  -- debe continuar hacia la aplicación, no clasificarse como duplicado.
  IF v_intent.estado <> 'pendiente'
    OR (v_intent.payment_id IS NOT NULL AND v_intent.payment_id <> p_payment_id)
    OR round(p_amount::numeric, 2) <> round(v_intent.monto::numeric, 2)
    OR p_currency <> v_intent.moneda THEN
    RETURN QUERY SELECT 'rechazado', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Un payment_id ya aplicado en otra concesión es un reenvío o una
  -- inconsistencia de referencias y no debe conceder acceso otra vez.
  IF EXISTS (
    SELECT 1
    FROM public.pagos AS p
    WHERE p.proveedor = 'mercado_pago'
      AND p.proveedor_pago_id = p_payment_id
      AND p.estado = 'aprobado'
  ) THEN
    RETURN QUERY
      SELECT 'duplicado', s.fecha_fin
      FROM public.suscripciones AS s
      WHERE s.id = v_intent.suscripcion_id;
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

  IF v_subscription.estado = 'exenta' THEN
    v_grant_state := 'no_aplicable';
    v_grant_start := NULL;
    v_grant_end := NULL;
    v_new_end := v_subscription.fecha_fin;
  ELSE
    v_grant_state := 'activa';
    v_grant_start := GREATEST(now(), COALESCE(v_subscription.fecha_fin, now()));
    v_grant_end := v_grant_start + make_interval(days => v_intent.dias_pase);
    v_new_end := v_grant_end;
  END IF;

  INSERT INTO public.pagos (
    dentista_id, suscripcion_id, intencion_pago_id, proveedor, proveedor_pago_id,
    proveedor_evento_id, metodo, periodo, plan_id, dias_pase, monto, moneda, estado, metadata
  ) VALUES (
    v_intent.dentista_id, v_intent.suscripcion_id, v_intent.id, 'mercado_pago', p_payment_id,
    p_event_id, v_method, NULL, v_intent.plan_id, v_intent.dias_pase,
    v_intent.monto, v_intent.moneda, 'aprobado', jsonb_build_object('source', 'prepaid_preference')
  ) RETURNING id INTO v_payment_id;

  INSERT INTO public.mercadopago_prepago_concesiones (
    dentista_id, suscripcion_id, intencion_pago_id, pago_id, proveedor_pago_id,
    plan_id, dias_pase, monto, moneda, fecha_inicio, fecha_fin, estado, metadata
  ) VALUES (
    v_intent.dentista_id, v_intent.suscripcion_id, v_intent.id, v_payment_id, p_payment_id,
    v_intent.plan_id, v_intent.dias_pase, v_intent.monto, v_intent.moneda,
    v_grant_start, v_grant_end, v_grant_state,
    jsonb_build_object('source', 'prepaid_preference', 'provider_event_id', p_event_id)
  );

  IF v_subscription.estado <> 'exenta' THEN
    UPDATE public.suscripciones
    SET estado = 'activa', fecha_fin = v_new_end, proveedor = 'mercado_pago', periodo = NULL
    WHERE id = v_subscription.id;
  END IF;

  UPDATE public.mercadopago_payment_intents
  SET estado = 'aprobado', payment_id = p_payment_id,
      metadata = metadata || jsonb_build_object('provider_event_id', p_event_id)
  WHERE id = v_intent.id;

  RETURN QUERY SELECT 'aplicado', v_new_end;
EXCEPTION WHEN unique_violation THEN
  RETURN QUERY
    SELECT 'duplicado', s.fecha_fin
    FROM public.suscripciones AS s
    WHERE s.id = v_intent.suscripcion_id;
END;
$$;

REVOKE ALL ON FUNCTION public.aplicar_pago_prepago(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_pago_prepago(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT)
  TO service_role;

COMMENT ON FUNCTION public.aplicar_pago_prepago(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT)
  IS 'Aplica una aprobación de Mercado Pago de forma idempotente y permite la transición pendiente-aprobado con el mismo payment_id.';
