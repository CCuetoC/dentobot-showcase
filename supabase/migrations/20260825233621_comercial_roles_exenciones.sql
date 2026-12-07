-- Modelo comercial mínimo: el rol de acceso y el estado de facturación son
-- conceptos separados. Una cuenta admin puede conservar su tenant para pruebas.

ALTER TABLE public.dentistas
  ADD COLUMN IF NOT EXISTS rol_acceso TEXT NOT NULL DEFAULT 'dentist';

ALTER TABLE public.dentistas
  DROP CONSTRAINT IF EXISTS dentistas_rol_acceso_check;

ALTER TABLE public.dentistas
  ADD CONSTRAINT dentistas_rol_acceso_check
  CHECK (rol_acceso IN ('admin', 'dentist'));

ALTER TABLE public.suscripciones
  DROP CONSTRAINT IF EXISTS suscripciones_estado_check;

ALTER TABLE public.suscripciones
  ADD CONSTRAINT suscripciones_estado_check
  CHECK (estado IN ('trial', 'activa', 'impaga', 'vencida', 'cancelada', 'exenta'));

ALTER TABLE public.suscripciones
  ADD COLUMN IF NOT EXISTS motivo_exencion TEXT;

CREATE INDEX IF NOT EXISTS idx_dentistas_rol_acceso
  ON public.dentistas(rol_acceso);

COMMENT ON COLUMN public.dentistas.rol_acceso IS
  'Rol de acceso: admin o dentist. No representa el estado comercial.';

COMMENT ON COLUMN public.suscripciones.motivo_exencion IS
  'Motivo auditable de una cuenta exenta, por ejemplo usuario_fundador.';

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
    RETURN QUERY SELECT true, 'cuenta_exenta', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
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

REVOKE ALL ON FUNCTION public.obtener_acceso_suscripcion(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_acceso_suscripcion(UUID) TO service_role;
