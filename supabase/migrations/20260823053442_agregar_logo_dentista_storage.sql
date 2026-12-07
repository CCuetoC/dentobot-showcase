-- Perfil visual por dentista. El archivo real vive en un bucket privado.
ALTER TABLE public.dentistas
  ADD COLUMN IF NOT EXISTS logo_storage_path TEXT;

COMMENT ON COLUMN public.dentistas.logo_storage_path IS
  'Ruta privada del logo del dentista en el bucket dentist-logos.';

-- Storage puede inicializar su esquema después de las migraciones de usuario
-- en algunos entornos locales. En producción la tabla existe y se conserva el
-- mismo alta/upsert del bucket; en un reset local la configuración de
-- `supabase/config.toml` crea el bucket cuando el servicio queda disponible.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'dentist-logos',
      'dentist-logos',
      false,
      524288,
      ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
    )
    ON CONFLICT (id) DO UPDATE SET
      public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END;
$$;
