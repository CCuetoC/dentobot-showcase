-- Fase 5a: base de aliases explícitos por tenant.
--
-- Esta migración no cambia todavía el comportamiento del matching. Primero
-- crea un almacén aislado y verificable para registrar abreviaciones válidas;
-- la retirada del fallback por palabras será una etapa posterior, después de
-- inventariar y probar los aliases reales.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'catalogo_servicios_id_dentista_key'
      AND conrelid = 'public.catalogo_servicios'::regclass
  ) THEN
    ALTER TABLE public.catalogo_servicios
      ADD CONSTRAINT catalogo_servicios_id_dentista_key
      UNIQUE (id, dentista_id);
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.catalogo_servicios_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dentista_id UUID NOT NULL
    REFERENCES public.dentistas(id) ON DELETE CASCADE,
  servicio_id UUID NOT NULL,
  alias TEXT NOT NULL,
  alias_normalizado TEXT NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT catalogo_servicios_aliases_alias_check
    CHECK (char_length(btrim(alias)) BETWEEN 1 AND 120),
  CONSTRAINT catalogo_servicios_aliases_normalizado_check
    CHECK (char_length(btrim(alias_normalizado)) BETWEEN 1 AND 120),
  CONSTRAINT catalogo_servicios_aliases_service_tenant_fk
    FOREIGN KEY (servicio_id, dentista_id)
    REFERENCES public.catalogo_servicios(id, dentista_id)
    ON DELETE CASCADE,
  CONSTRAINT catalogo_servicios_aliases_unique_per_tenant
    UNIQUE (dentista_id, alias_normalizado)
);

COMMENT ON TABLE public.catalogo_servicios_aliases IS
  'Abreviaciones explícitas de procedimientos, aisladas por dentista. La forma normalizada la genera el mismo normalizador de TypeScript.';
COMMENT ON COLUMN public.catalogo_servicios_aliases.alias IS
  'Forma original introducida por el dentista, conservada para auditoría y edición.';
COMMENT ON COLUMN public.catalogo_servicios_aliases.alias_normalizado IS
  'Resultado de normalizarTexto(): Unicode NFD, sin diacríticos, minúsculas, puntuación como espacios y espacios colapsados.';

ALTER TABLE public.catalogo_servicios_aliases ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.catalogo_servicios_aliases
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.catalogo_servicios_aliases TO service_role;
