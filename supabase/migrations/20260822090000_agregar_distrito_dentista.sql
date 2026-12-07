-- DentoBot: separar ciudad y distrito en el perfil profesional.
-- Es aditivo y opcional para preservar perfiles existentes.

ALTER TABLE public.dentistas
  ADD COLUMN IF NOT EXISTS distrito TEXT;
