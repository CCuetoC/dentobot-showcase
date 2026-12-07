-- DentoBot: métricas de volumen de texto y audio sin almacenar el contenido clínico.

ALTER TABLE public.ai_usage_events
  ADD COLUMN IF NOT EXISTS palabras_entrada INTEGER NOT NULL DEFAULT 0
    CHECK (palabras_entrada >= 0);

DROP FUNCTION IF EXISTS public.obtener_metricas_ia(TIMESTAMPTZ, TIMESTAMPTZ, UUID);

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
  caracteres BIGINT,
  palabras BIGINT,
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
    COALESCE(SUM(e.caracteres_entrada), 0)::BIGINT,
    COALESCE(SUM(e.palabras_entrada), 0)::BIGINT,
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
