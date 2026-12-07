-- DentoBot: agregados administrativos de Usage/Costs de OpenAI.

CREATE TABLE IF NOT EXISTS public.openai_usage_daily (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha_inicio TIMESTAMPTZ NOT NULL,
  fecha_fin TIMESTAMPTZ NOT NULL,
  modelo TEXT,
  tipo_metrica TEXT NOT NULL CHECK (tipo_metrica IN ('completions', 'audio_transcriptions', 'costs')),
  proyecto_openai TEXT,
  solicitudes INTEGER NOT NULL DEFAULT 0,
  tokens_entrada BIGINT NOT NULL DEFAULT 0,
  tokens_salida BIGINT NOT NULL DEFAULT 0,
  segundos_audio BIGINT NOT NULL DEFAULT 0,
  costo_usd NUMERIC(12,6) NOT NULL DEFAULT 0,
  sincronizado_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (fecha_inicio, fecha_fin, modelo, tipo_metrica, proyecto_openai)
);

CREATE INDEX IF NOT EXISTS idx_openai_usage_daily_fecha
  ON public.openai_usage_daily(fecha_inicio DESC, tipo_metrica);

ALTER TABLE public.openai_usage_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.openai_usage_daily FROM PUBLIC;

DROP POLICY IF EXISTS deny_anon_openai_usage_daily ON public.openai_usage_daily;
CREATE POLICY deny_anon_openai_usage_daily ON public.openai_usage_daily
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
