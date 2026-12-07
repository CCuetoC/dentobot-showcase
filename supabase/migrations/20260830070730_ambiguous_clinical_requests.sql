-- Guarda el contexto mínimo para que un botón de desambiguación sea seguro
-- entre invocaciones de Edge Functions. Nunca almacena precios ni datos clínicos
-- completos; solo la orden textual y los nombres canónicos candidatos.
CREATE TABLE IF NOT EXISTS public.ambiguous_clinical_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE CASCADE,
  chat_id BIGINT NOT NULL,
  source_message_id BIGINT,
  original_text TEXT NOT NULL CHECK (char_length(original_text) BETWEEN 1 AND 4000),
  candidates JSONB NOT NULL CHECK (jsonb_typeof(candidates) = 'array'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'used', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '10 minutes'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ambiguous_clinical_requests_tenant_status
  ON public.ambiguous_clinical_requests (dentista_id, status, expires_at);

ALTER TABLE public.ambiguous_clinical_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ambiguous_clinical_requests FROM PUBLIC;
