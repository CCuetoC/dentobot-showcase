-- Reconciliación forward-only de métricas de IA.
-- Conserva los límites actuales por rol y el día calendario de Lima, pero
-- evita que una entrada antigua con valores nulos viole columnas NOT NULL.
CREATE OR REPLACE FUNCTION public.registrar_uso_ia(
  p_dentista_id UUID,
  p_tipo_entrada TEXT,
  p_modelo TEXT,
  p_caracteres_entrada INTEGER DEFAULT 0,
  p_segundos_audio INTEGER DEFAULT 0,
  p_cotizacion_id UUID DEFAULT NULL,
  p_correlation_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  solicitudes_ventana INTEGER;
  solicitudes_dia INTEGER;
  nuevo_id UUID;
  es_admin BOOLEAN;
  limite_ventana INTEGER;
  limite_dia INTEGER;
  inicio_dia_lima TIMESTAMPTZ;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_dentista_id::TEXT, 0));

  SELECT d.rol_acceso = 'admin'
    INTO es_admin
  FROM public.dentistas AS d
  WHERE d.id = p_dentista_id;

  -- El administrador mantiene protección antiabuso, pero necesita margen
  -- para pruebas repetidas: 30 eventos/10 min y 200 eventos/día.
  limite_ventana := CASE WHEN COALESCE(es_admin, false) THEN 30 ELSE 10 END;
  limite_dia := CASE WHEN COALESCE(es_admin, false) THEN 200 ELSE 50 END;
  inicio_dia_lima := date_trunc('day', now() AT TIME ZONE 'America/Lima')
    AT TIME ZONE 'America/Lima';

  SELECT COUNT(*) INTO solicitudes_ventana
  FROM public.ai_usage_events
  WHERE dentista_id = p_dentista_id
    AND created_at >= now() - INTERVAL '10 minutes';

  IF solicitudes_ventana >= limite_ventana THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'window_limit');
  END IF;

  SELECT COUNT(*) INTO solicitudes_dia
  FROM public.ai_usage_events
  WHERE dentista_id = p_dentista_id
    AND created_at >= inicio_dia_lima;

  IF solicitudes_dia >= limite_dia THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'daily_limit');
  END IF;

  INSERT INTO public.ai_usage_events (
    dentista_id, tipo_entrada, modelo, caracteres_entrada, segundos_audio,
    cotizacion_id, correlation_id
  ) VALUES (
    p_dentista_id, p_tipo_entrada, p_modelo,
    COALESCE(p_caracteres_entrada, 0), COALESCE(p_segundos_audio, 0),
    p_cotizacion_id, p_correlation_id
  ) RETURNING id INTO nuevo_id;

  RETURN jsonb_build_object(
    'allowed', true,
    'event_id', nuevo_id,
    'window_remaining', limite_ventana - 1 - solicitudes_ventana,
    'daily_remaining', limite_dia - 1 - solicitudes_dia
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER, UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER, UUID, UUID) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER, UUID, UUID) TO service_role;
