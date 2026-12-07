-- DentoBot: límites de entrada, frecuencia y registro mínimo de uso de IA.

CREATE TABLE IF NOT EXISTS public.ai_usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE CASCADE,
  tipo_entrada TEXT NOT NULL CHECK (tipo_entrada IN ('text', 'audio')),
  modelo TEXT NOT NULL,
  caracteres_entrada INTEGER NOT NULL DEFAULT 0 CHECK (caracteres_entrada >= 0),
  segundos_audio INTEGER NOT NULL DEFAULT 0 CHECK (segundos_audio >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_dentista_created
  ON public.ai_usage_events(dentista_id, created_at DESC);

ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ai_usage_events FROM PUBLIC;

DROP POLICY IF EXISTS deny_anon_ai_usage_events ON public.ai_usage_events;
CREATE POLICY deny_anon_ai_usage_events ON public.ai_usage_events
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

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
BEGIN
  -- Evita que dos solicitudes simultáneas del mismo dentista superen el límite.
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
  );

  RETURN jsonb_build_object(
    'allowed', true,
    'window_remaining', 9 - solicitudes_ventana,
    'daily_remaining', 49 - solicitudes_dia
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_uso_ia(UUID, TEXT, TEXT, INTEGER, INTEGER) TO service_role;
