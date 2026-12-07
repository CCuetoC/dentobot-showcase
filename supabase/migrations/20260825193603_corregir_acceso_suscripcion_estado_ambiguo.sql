CREATE OR REPLACE FUNCTION public.obtener_acceso_suscripcion(p_dentista_id uuid)
RETURNS TABLE(permitido boolean, motivo text, estado text, cotizaciones_emitidas bigint, limite_prueba integer, fecha_fin timestamp with time zone)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_suscripcion public.suscripciones%ROWTYPE;
  v_emitidas BIGINT;
BEGIN
  SELECT s.* INTO v_suscripcion
  FROM public.suscripciones AS s
  WHERE s.dentista_id = p_dentista_id
    AND s.estado IN ('trial', 'activa', 'impaga')
  ORDER BY s.created_at DESC
  LIMIT 1;

  SELECT COUNT(*) INTO v_emitidas
  FROM public.cotizaciones_tracker AS ct
  WHERE ct.dentista_id = p_dentista_id
    AND ct.estado = 'confirmado';

  IF v_suscripcion.id IS NULL THEN
    RETURN QUERY SELECT false, 'sin_suscripcion', NULL::TEXT, v_emitidas, 30, NULL::TIMESTAMPTZ;
  ELSIF v_suscripcion.estado = 'activa'
    AND (v_suscripcion.fecha_fin IS NULL OR v_suscripcion.fecha_fin > now()) THEN
    RETURN QUERY SELECT true, 'suscripcion_activa', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSIF v_suscripcion.estado = 'impaga' THEN
    RETURN QUERY SELECT false, 'pago_pendiente', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSIF v_suscripcion.estado = 'trial' AND v_emitidas < v_suscripcion.limite_prueba_cotizaciones THEN
    RETURN QUERY SELECT true, 'prueba_activa', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSE
    RETURN QUERY SELECT false, 'prueba_agotada', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  END IF;
END;
$function$;
