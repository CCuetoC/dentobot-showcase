-- DentoBot: vincula el consumo de IA con la cotización y expone métricas agregadas.

ALTER TABLE public.cotizaciones_tracker
  ADD COLUMN IF NOT EXISTS correlation_id UUID;

ALTER TABLE public.ai_usage_events
  ADD COLUMN IF NOT EXISTS cotizacion_id UUID REFERENCES public.cotizaciones_tracker(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS correlation_id UUID;

CREATE INDEX IF NOT EXISTS idx_ai_usage_cotizacion
  ON public.ai_usage_events(cotizacion_id)
  WHERE cotizacion_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_usage_correlation
  ON public.ai_usage_events(correlation_id)
  WHERE correlation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_cotizaciones_correlation
  ON public.cotizaciones_tracker(correlation_id)
  WHERE correlation_id IS NOT NULL;

-- Reemplaza la firma anterior para que el evento nazca ya correlacionado.
DROP FUNCTION IF EXISTS public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER);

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
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_dentista_id::TEXT, 0));

  SELECT COUNT(*) INTO solicitudes_ventana
  FROM public.ai_usage_events
  WHERE dentista_id = p_dentista_id
    AND created_at >= now() - INTERVAL '10 minutes';

  IF solicitudes_ventana >= 10 THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'window_limit');
  END IF;

  SELECT COUNT(*) INTO solicitudes_dia
  FROM public.ai_usage_events
  WHERE dentista_id = p_dentista_id
    AND created_at >= date_trunc('day', now());

  IF solicitudes_dia >= 50 THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'daily_limit');
  END IF;

  INSERT INTO public.ai_usage_events (
    dentista_id, tipo_entrada, modelo, caracteres_entrada, segundos_audio,
    cotizacion_id, correlation_id
  ) VALUES (
    p_dentista_id, p_tipo_entrada, p_modelo,
    p_caracteres_entrada, p_segundos_audio,
    p_cotizacion_id, p_correlation_id
  ) RETURNING id INTO nuevo_id;

  RETURN jsonb_build_object(
    'allowed', true,
    'event_id', nuevo_id,
    'window_remaining', 9 - solicitudes_ventana,
    'daily_remaining', 49 - solicitudes_dia
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER, UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER, UUID, UUID) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER, UUID, UUID) TO service_role;

-- Solo para administración. No se expone a Telegram ni a clientes públicos.
CREATE OR REPLACE FUNCTION public.obtener_metricas_ia(
  p_desde TIMESTAMPTZ,
  p_hasta TIMESTAMPTZ,
  p_dentista_id UUID DEFAULT NULL
)
RETURNS TABLE (
  modelo TEXT,
  solicitudes BIGINT,
  solicitudes_completadas BIGINT,
  solicitudes_con_cotizacion BIGINT,
  tokens_entrada BIGINT,
  tokens_salida BIGINT,
  tokens_totales BIGINT,
  tokens_minimos INTEGER,
  tokens_maximos INTEGER,
  tokens_promedio NUMERIC,
  tokens_mediana NUMERIC,
  tokens_p95 NUMERIC,
  segundos_audio BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    e.modelo,
    COUNT(*)::BIGINT,
    COUNT(*) FILTER (WHERE e.estado = 'completed')::BIGINT,
    COUNT(*) FILTER (WHERE e.cotizacion_id IS NOT NULL)::BIGINT,
    COALESCE(SUM(e.input_tokens), 0)::BIGINT,
    COALESCE(SUM(e.output_tokens), 0)::BIGINT,
    COALESCE(SUM(e.total_tokens), 0)::BIGINT,
    MIN(e.total_tokens),
    MAX(e.total_tokens),
    ROUND(AVG(e.total_tokens)::NUMERIC, 2),
    PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY e.total_tokens),
    PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY e.total_tokens),
    COALESCE(SUM(e.segundos_audio), 0)::BIGINT
  FROM public.ai_usage_events e
  WHERE e.created_at >= p_desde
    AND e.created_at < p_hasta
    AND (p_dentista_id IS NULL OR e.dentista_id = p_dentista_id)
  GROUP BY e.modelo
  ORDER BY e.modelo;
$$;

REVOKE ALL ON FUNCTION public.obtener_metricas_ia(TIMESTAMPTZ, TIMESTAMPTZ, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.obtener_metricas_ia(TIMESTAMPTZ, TIMESTAMPTZ, UUID) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_metricas_ia(TIMESTAMPTZ, TIMESTAMPTZ, UUID) TO service_role;
