-- DentoBot: métricas exactas devueltas por OpenAI por solicitud.

ALTER TABLE public.ai_usage_events
  ADD COLUMN IF NOT EXISTS openai_request_id TEXT,
  ADD COLUMN IF NOT EXISTS input_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS output_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS total_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS estado TEXT NOT NULL DEFAULT 'pending'
    CHECK (estado IN ('pending', 'completed', 'failed'));

CREATE INDEX IF NOT EXISTS idx_ai_usage_model_created
  ON public.ai_usage_events(modelo, created_at DESC);

CREATE OR REPLACE FUNCTION public.registrar_uso_ia(
  p_dentista_id UUID,
  p_tipo_entrada TEXT,
  p_modelo TEXT,
  p_caracteres_entrada INTEGER DEFAULT 0,
  p_segundos_audio INTEGER DEFAULT 0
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
    dentista_id, tipo_entrada, modelo, caracteres_entrada, segundos_audio
  ) VALUES (
    p_dentista_id, p_tipo_entrada, p_modelo,
    p_caracteres_entrada, p_segundos_audio
  ) RETURNING id INTO nuevo_id;

  RETURN jsonb_build_object(
    'allowed', true,
    'event_id', nuevo_id,
    'window_remaining', 9 - solicitudes_ventana,
    'daily_remaining', 49 - solicitudes_dia
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER) TO service_role;
