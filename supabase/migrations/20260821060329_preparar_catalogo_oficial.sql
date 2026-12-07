-- DentoBot: preparación del catálogo oficial
-- Esta migración no importa todavía los 116 servicios.
-- Solo amplía el modelo actual para permitir una carga controlada y reversible.

ALTER TABLE public.catalogo_servicios
  ADD COLUMN IF NOT EXISTS codigo_cdt TEXT,
  ADD COLUMN IF NOT EXISTS descripcion_comercial TEXT,
  ADD COLUMN IF NOT EXISTS costo_laboratorio NUMERIC(10,2) NOT NULL DEFAULT 0
    CHECK (costo_laboratorio >= 0),
  ADD COLUMN IF NOT EXISTS permite_descuento BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS origen_catalogo TEXT NOT NULL DEFAULT 'demo'
    CHECK (origen_catalogo IN ('oficial', 'demo', 'legacy'));

COMMENT ON COLUMN public.catalogo_servicios.codigo_cdt IS
  'Código CDT de referencia; no es necesariamente único entre variantes clínicas.';

COMMENT ON COLUMN public.catalogo_servicios.descripcion_comercial IS
  'Descripción fija del procedimiento para catálogo y PDF; no es una observación del paciente.';

COMMENT ON COLUMN public.catalogo_servicios.origen_catalogo IS
  'Origen del registro: oficial, demo o legacy.';

CREATE INDEX IF NOT EXISTS idx_catalogo_servicios_codigo_cdt
  ON public.catalogo_servicios(codigo_cdt);

CREATE INDEX IF NOT EXISTS idx_catalogo_servicios_origen
  ON public.catalogo_servicios(origen_catalogo);

-- Los nueve registros iniciales fueron creados para pruebas internas.
-- Se conservan para no romper datos históricos, pero dejan de ser activos.
UPDATE public.catalogo_servicios
SET origen_catalogo = 'legacy',
    activo = false
WHERE origen_catalogo = 'demo';
