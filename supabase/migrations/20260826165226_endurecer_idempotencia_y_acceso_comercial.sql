-- DentoBot: claims atómicos para emisión de PDF y autorización comercial
-- fail-closed. Las funciones son privadas para service_role.

ALTER TABLE public.cotizaciones_tracker
  ADD COLUMN IF NOT EXISTS emision_en_proceso BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS emision_iniciada_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_cotizaciones_emision_proceso
  ON public.cotizaciones_tracker(dentista_id, emision_en_proceso, emision_iniciada_at)
  WHERE estado IN ('pendiente', 'corrigiendo');

CREATE OR REPLACE FUNCTION public.reclamar_cotizacion_emision(
  p_cotizacion_id UUID,
  p_dentista_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_reclamada BOOLEAN;
  v_filas INTEGER;
BEGIN
  UPDATE public.cotizaciones_tracker
  SET emision_en_proceso = true,
      emision_iniciada_at = now()
  WHERE id = p_cotizacion_id
    AND dentista_id = p_dentista_id
    AND estado IN ('pendiente', 'corrigiendo')
    AND (
      emision_en_proceso = false
      OR emision_iniciada_at IS NULL
      OR emision_iniciada_at < now() - interval '10 minutes'
    );

  GET DIAGNOSTICS v_filas = ROW_COUNT;
  v_reclamada := v_filas > 0;
  RETURN v_reclamada;
END;
$function$;

CREATE OR REPLACE FUNCTION public.liberar_cotizacion_emision(
  p_cotizacion_id UUID,
  p_dentista_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_liberada BOOLEAN;
  v_filas INTEGER;
BEGIN
  UPDATE public.cotizaciones_tracker
  SET emision_en_proceso = false,
      emision_iniciada_at = NULL
  WHERE id = p_cotizacion_id
    AND dentista_id = p_dentista_id
    AND emision_en_proceso = true;

  GET DIAGNOSTICS v_filas = ROW_COUNT;
  v_liberada := v_filas > 0;
  RETURN v_liberada;
END;
$function$;

REVOKE ALL ON FUNCTION public.reclamar_cotizacion_emision(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.liberar_cotizacion_emision(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reclamar_cotizacion_emision(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.liberar_cotizacion_emision(UUID, UUID) TO service_role;

-- Mantener exenta como estado comercial válido en la autoridad SQL.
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
    AND s.estado IN ('trial', 'activa', 'impaga', 'exenta')
  ORDER BY s.created_at DESC
  LIMIT 1;

  SELECT COUNT(*) INTO v_emitidas
  FROM public.cotizaciones_tracker AS ct
  WHERE ct.dentista_id = p_dentista_id AND ct.estado = 'confirmado';

  IF v_suscripcion.id IS NULL THEN
    RETURN QUERY SELECT false, 'sin_suscripcion', NULL::TEXT, v_emitidas, 30, NULL::TIMESTAMPTZ;
  ELSIF v_suscripcion.estado = 'exenta' THEN
    RETURN QUERY SELECT true, 'cuenta_exenta', v_suscripcion.estado, v_emitidas, v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSIF v_suscripcion.estado = 'activa'
    AND (v_suscripcion.fecha_fin IS NULL OR v_suscripcion.fecha_fin > now()) THEN
    RETURN QUERY SELECT true, 'suscripcion_activa', v_suscripcion.estado, v_emitidas, v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSIF v_suscripcion.estado = 'impaga' THEN
    RETURN QUERY SELECT false, 'pago_pendiente', v_suscripcion.estado, v_emitidas, v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSIF v_suscripcion.estado = 'trial' AND v_emitidas < v_suscripcion.limite_prueba_cotizaciones THEN
    RETURN QUERY SELECT true, 'prueba_activa', v_suscripcion.estado, v_emitidas, v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSE
    RETURN QUERY SELECT false, 'prueba_agotada', v_suscripcion.estado, v_emitidas, v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.obtener_acceso_suscripcion(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_acceso_suscripcion(UUID) TO service_role;
