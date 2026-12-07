-- Ledger de concesiones para pases prepago de Checkout Pro.
-- Solo registra pagos aprobados a partir de esta migración. Un reembolso de
-- un pago histórico sin concesión queda en revisión manual para no inferir
-- fechas ni revocar acceso de forma insegura.
CREATE TABLE IF NOT EXISTS public.mercadopago_prepago_concesiones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE RESTRICT,
    suscripcion_id UUID NOT NULL REFERENCES public.suscripciones(id) ON DELETE RESTRICT,
    intencion_pago_id UUID NOT NULL REFERENCES public.mercadopago_payment_intents(id) ON DELETE RESTRICT,
    pago_id UUID REFERENCES public.pagos(id) ON DELETE RESTRICT,
    proveedor_pago_id TEXT NOT NULL,
    plan_id TEXT NOT NULL CHECK (plan_id IN ('pass_1m', 'pass_3m', 'pass_6m', 'pass_1y')),
    dias_pase INTEGER NOT NULL CHECK (dias_pase IN (30, 90, 180, 365)),
    monto NUMERIC(12,2) NOT NULL CHECK (monto >= 0),
    moneda TEXT NOT NULL CHECK (moneda = 'PEN'),
    fecha_inicio TIMESTAMPTZ,
    fecha_fin TIMESTAMPTZ,
    estado TEXT NOT NULL CHECK (estado IN ('activa', 'revocada', 'no_aplicable', 'revision_manual')) DEFAULT 'activa',
    revocado_at TIMESTAMPTZ,
    revocado_event_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT mercadopago_prepago_concesiones_dates_check
      CHECK (fecha_fin IS NULL OR fecha_inicio IS NULL OR fecha_fin >= fecha_inicio)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mp_prepago_concesiones_intencion
  ON public.mercadopago_prepago_concesiones(intencion_pago_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mp_prepago_concesiones_provider_payment
  ON public.mercadopago_prepago_concesiones(proveedor_pago_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mp_prepago_concesiones_pago
  ON public.mercadopago_prepago_concesiones(pago_id)
  WHERE pago_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_mp_prepago_concesiones_subscription_state_end
  ON public.mercadopago_prepago_concesiones(suscripcion_id, estado, fecha_fin DESC);

ALTER TABLE public.mercadopago_prepago_concesiones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mercadopago_prepago_concesiones FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.mercadopago_prepago_concesiones TO service_role;

CREATE OR REPLACE FUNCTION public.set_mp_prepago_concesion_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_mp_prepago_concesiones_updated_at
  ON public.mercadopago_prepago_concesiones;
CREATE TRIGGER tr_mp_prepago_concesiones_updated_at
BEFORE UPDATE ON public.mercadopago_prepago_concesiones
FOR EACH ROW EXECUTE FUNCTION public.set_mp_prepago_concesion_updated_at();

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

  IF v_intent.payment_id = p_payment_id OR EXISTS (
    SELECT 1
    FROM public.pagos AS p
    WHERE p.proveedor = 'mercado_pago' AND p.proveedor_pago_id = p_payment_id
  ) THEN
    RETURN QUERY
      SELECT 'duplicado', s.fecha_fin
      FROM public.suscripciones AS s
      WHERE s.id = v_intent.suscripcion_id;
    RETURN;
  END IF;

  -- Una intención aprobada ya tiene una concesión. Un identificador de pago
  -- distinto no puede convertir la misma intención en una segunda compra.
  IF v_intent.estado = 'aprobado' THEN
    RETURN QUERY SELECT 'rechazado', NULL::TIMESTAMPTZ;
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

CREATE OR REPLACE FUNCTION public.revocar_pago_prepago(
  p_intencion_id UUID,
  p_payment_id TEXT,
  p_event_id TEXT
)
RETURNS TABLE(resultado TEXT, fecha_fin TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent public.mercadopago_payment_intents%ROWTYPE;
  v_subscription public.suscripciones%ROWTYPE;
  v_payment public.pagos%ROWTYPE;
  v_grant public.mercadopago_prepago_concesiones%ROWTYPE;
  v_restored_end TIMESTAMPTZ;
BEGIN
  IF p_intencion_id IS NULL OR p_payment_id IS NULL OR p_event_id IS NULL THEN
    RETURN QUERY SELECT 'revision_manual', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT * INTO v_intent
  FROM public.mercadopago_payment_intents
  WHERE id = p_intencion_id
  FOR UPDATE;
  IF v_intent.id IS NULL THEN
    RETURN QUERY SELECT 'revision_manual', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT * INTO v_payment
  FROM public.pagos AS p
  WHERE p.intencion_pago_id = v_intent.id
    AND p.proveedor = 'mercado_pago'
    AND p.proveedor_pago_id = p_payment_id
  FOR UPDATE;

  UPDATE public.mercadopago_payment_intents
  SET estado = 'reembolsado', payment_id = COALESCE(payment_id, p_payment_id),
      metadata = metadata || jsonb_build_object('refund_event_id', p_event_id, 'refund_status', 'refunded')
  WHERE id = v_intent.id;

  IF v_payment.id IS NULL THEN
    RETURN QUERY SELECT 'revision_manual', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  UPDATE public.pagos
  SET estado = 'reembolsado', proveedor_evento_id = p_event_id,
      metadata = metadata || jsonb_build_object('refund_event_id', p_event_id, 'refund_status', 'refunded')
  WHERE id = v_payment.id;

  SELECT * INTO v_grant
  FROM public.mercadopago_prepago_concesiones AS c
  WHERE c.intencion_pago_id = v_intent.id
    AND c.proveedor_pago_id = p_payment_id
  FOR UPDATE;

  IF v_grant.id IS NULL THEN
    RETURN QUERY SELECT 'revision_manual', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT * INTO v_subscription
  FROM public.suscripciones AS s
  WHERE s.id = v_grant.suscripcion_id AND s.dentista_id = v_grant.dentista_id
  FOR UPDATE;
  IF v_subscription.id IS NULL THEN
    RETURN QUERY SELECT 'revision_manual', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_grant.estado = 'revocada' THEN
    RETURN QUERY SELECT 'duplicado', v_subscription.fecha_fin;
    RETURN;
  END IF;

  IF v_grant.estado = 'no_aplicable' THEN
    RETURN QUERY SELECT 'no_aplicable', v_subscription.fecha_fin;
    RETURN;
  END IF;

  IF v_grant.estado <> 'activa' THEN
    RETURN QUERY SELECT 'revision_manual', v_subscription.fecha_fin;
    RETURN;
  END IF;

  UPDATE public.mercadopago_prepago_concesiones
  SET estado = 'revocada', revocado_at = now(), revocado_event_id = p_event_id,
      metadata = metadata || jsonb_build_object('refund_event_id', p_event_id, 'refund_status', 'refunded')
  WHERE id = v_grant.id;

  SELECT max(c.fecha_fin) INTO v_restored_end
  FROM public.mercadopago_prepago_concesiones AS c
  WHERE c.suscripcion_id = v_grant.suscripcion_id
    AND c.estado = 'activa';

  IF v_restored_end IS NULL THEN
    v_restored_end := CASE
      WHEN v_grant.fecha_inicio IS NOT NULL AND v_grant.fecha_inicio > now() THEN v_grant.fecha_inicio
      ELSE now()
    END;
  END IF;

  IF v_subscription.estado <> 'exenta' THEN
    UPDATE public.suscripciones
    SET estado = CASE WHEN v_restored_end > now() THEN 'activa' ELSE 'vencida' END,
        fecha_fin = v_restored_end,
        proveedor = 'mercado_pago', periodo = NULL
    WHERE id = v_subscription.id;
  END IF;

  RETURN QUERY SELECT 'reembolso_aplicado', v_restored_end;
END;
$$;

REVOKE ALL ON FUNCTION public.aplicar_pago_prepago(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_pago_prepago(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.revocar_pago_prepago(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revocar_pago_prepago(UUID, TEXT, TEXT) TO service_role;

COMMENT ON TABLE public.mercadopago_prepago_concesiones IS
  'Ledger idempotente de concesiones de acceso de pases prepago. Reembolsos sin concesión quedan en revisión manual.';
COMMENT ON FUNCTION public.revocar_pago_prepago(UUID, TEXT, TEXT) IS
  'Revoca una concesión conocida y recalcula solo el acceso derivado de concesiones no revocadas; no infiere pagos históricos.';
