ALTER TABLE public.dentistas
  ADD COLUMN IF NOT EXISTS paleta_color TEXT NOT NULL DEFAULT 'verde-esmeralda'
  CHECK (paleta_color IN ('verde-esmeralda', 'azul-profesional', 'azul-marino', 'terracota'));

COMMENT ON COLUMN public.dentistas.paleta_color IS
  'Paleta visual elegida por el dentista para documentos y reportes.';
