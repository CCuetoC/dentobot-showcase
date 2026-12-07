-- Auditoría administrativa de la fuente Dentalink.
-- No participa en el prompt de IA ni en el cálculo financiero.
CREATE TABLE IF NOT EXISTS public.dentalink_catalog_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_batch_id UUID NOT NULL,
  source_file TEXT NOT NULL,
  source_page INTEGER NOT NULL CHECK (source_page > 0),
  raw_name TEXT NOT NULL CHECK (char_length(raw_name) BETWEEN 1 AND 500),
  normalized_name TEXT NOT NULL CHECK (char_length(normalized_name) BETWEEN 1 AND 500),
  source_code TEXT,
  source_category TEXT,
  observed_price NUMERIC(12, 2) CHECK (observed_price IS NULL OR observed_price >= 0),
  observed_lab_cost NUMERIC(12, 2) CHECK (observed_lab_cost IS NULL OR observed_lab_cost >= 0),
  source_notes TEXT,
  classification TEXT NOT NULL DEFAULT 'pendiente_clasificacion'
    CHECK (classification IN ('procedimiento_distinto', 'posible_duplicado', 'dato_invalido', 'pendiente_clasificacion')),
  proposed_canonical_name TEXT,
  decision_reason TEXT,
  status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (status IN ('pendiente', 'aprobado', 'rechazado', 'mapeado')),
  reviewed_by UUID REFERENCES public.dentistas(id),
  reviewed_at TIMESTAMPTZ,
  global_service_id UUID REFERENCES public.catalogo_servicios(id),
  tenant_service_id UUID REFERENCES public.catalogo_servicios(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dentalink_catalog_audit_batch_status
  ON public.dentalink_catalog_audit (audit_batch_id, status);

CREATE INDEX IF NOT EXISTS idx_dentalink_catalog_audit_normalized_name
  ON public.dentalink_catalog_audit (normalized_name);

ALTER TABLE public.dentalink_catalog_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.dentalink_catalog_audit FROM PUBLIC;
REVOKE ALL ON TABLE public.dentalink_catalog_audit FROM anon, authenticated;
