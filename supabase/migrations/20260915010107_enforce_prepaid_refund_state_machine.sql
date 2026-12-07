-- Hace idempotente el reembolso sin marcar la intención como reembolsada
-- cuando no existe un pago/concesión atribuible. La revocación se ejecuta
-- únicamente después de validar toda la cadena intención -> pago -> concesión
-- -> suscripción bajo bloqueo de fila.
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
  v_payment public.pagos%ROWTYPE;
  v_grant public.mercadopago_prepago_concesiones%ROWTYPE;
  v_subscription public.suscripciones%ROWTYPE;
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
  IF v_intent.id IS NULL
    OR (v_intent.payment_id IS NOT NULL AND v_intent.payment_id <> p_payment_id) THEN
    RETURN QUERY SELECT 'revision_manual', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT * INTO v_payment
  FROM public.pagos AS p
  WHERE p.intencion_pago_id = v_intent.id
    AND p.proveedor = 'mercado_pago'
    AND p.proveedor_pago_id = p_payment_id
  FOR UPDATE;
  IF v_payment.id IS NULL THEN
    RETURN QUERY SELECT 'revision_manual', NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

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
    UPDATE public.mercadopago_payment_intents
    SET estado = 'reembolsado', payment_id = COALESCE(payment_id, p_payment_id),
        metadata = metadata || jsonb_build_object('refund_event_id', p_event_id, 'refund_status', 'refunded')
    WHERE id = v_intent.id;

    UPDATE public.pagos
    SET estado = 'reembolsado', proveedor_evento_id = p_event_id,
        metadata = metadata || jsonb_build_object('refund_event_id', p_event_id, 'refund_status', 'refunded')
    WHERE id = v_payment.id;

    RETURN QUERY SELECT 'no_aplicable', v_subscription.fecha_fin;
    RETURN;
  END IF;

  IF v_grant.estado <> 'activa' THEN
    RETURN QUERY SELECT 'revision_manual', v_subscription.fecha_fin;
    RETURN;
  END IF;

  UPDATE public.mercadopago_payment_intents
  SET estado = 'reembolsado', payment_id = COALESCE(payment_id, p_payment_id),
      metadata = metadata || jsonb_build_object('refund_event_id', p_event_id, 'refund_status', 'refunded')
  WHERE id = v_intent.id;

  UPDATE public.pagos
  SET estado = 'reembolsado', proveedor_evento_id = p_event_id,
      metadata = metadata || jsonb_build_object('refund_event_id', p_event_id, 'refund_status', 'refunded')
  WHERE id = v_payment.id;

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

REVOKE ALL ON FUNCTION public.revocar_pago_prepago(UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revocar_pago_prepago(UUID, TEXT, TEXT)
  TO service_role;

COMMENT ON FUNCTION public.revocar_pago_prepago(UUID, TEXT, TEXT)
  IS 'Revoca una concesión atribuible de forma idempotente y deja en revisión manual las referencias incompletas.';
