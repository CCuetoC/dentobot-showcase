-- Fase 2: conservar intentos externos sin cerrar una intención por un rechazo
-- y permitir una aprobación posterior que cumpla el contrato financiero.
-- No se almacenan datos de tarjeta: solo identificadores y metadata operativa.
CREATE TABLE IF NOT EXISTS public.mercadopago_payment_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    intencion_pago_id UUID NOT NULL REFERENCES public.mercadopago_payment_intents(id) ON DELETE RESTRICT,
    dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE RESTRICT,
    provider_payment_id TEXT NOT NULL,
    provider_event_id TEXT NOT NULL,
    provider_status TEXT,
    status_detail TEXT,
    monto NUMERIC(12,2),
    moneda TEXT,
    metodo TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT mercadopago_payment_attempts_amount_check
      CHECK (monto IS NULL OR monto >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mp_payment_attempts_provider_payment
  ON public.mercadopago_payment_attempts(provider_payment_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mp_payment_attempts_provider_event
  ON public.mercadopago_payment_attempts(provider_event_id);

CREATE INDEX IF NOT EXISTS idx_mp_payment_attempts_intent_created
  ON public.mercadopago_payment_attempts(intencion_pago_id, created_at DESC);

ALTER TABLE public.mercadopago_payment_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mercadopago_payment_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.mercadopago_payment_attempts TO service_role;

CREATE OR REPLACE FUNCTION public.set_mp_payment_attempt_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_mp_payment_attempts_updated_at
  ON public.mercadopago_payment_attempts;
CREATE TRIGGER tr_mp_payment_attempts_updated_at
BEFORE UPDATE ON public.mercadopago_payment_attempts
FOR EACH ROW EXECUTE FUNCTION public.set_mp_payment_attempt_updated_at();

COMMENT ON TABLE public.mercadopago_payment_attempts IS
  'Intentos externos de Mercado Pago sin datos de tarjeta; los pagos aprobados aplicados siguen representados en public.pagos.';

-- Una intención pendiente, rechazada o cancelada puede recibir una aprobación
-- posterior con otro payment_id si el contrato de importe y moneda coincide.
-- Una intención aprobada conserva la protección de un solo pago/concesión.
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

  IF v_intent.estado NOT IN ('pendiente', 'rechazado', 'cancelado')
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
  IS 'Aplica de forma idempotente una aprobación pendiente, rechazada o cancelada cuando el importe y la moneda coinciden; una intención aprobada no se reutiliza.';
