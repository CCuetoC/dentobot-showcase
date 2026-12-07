-- DentoBot: aislamiento del catálogo por dentista.
-- La plantilla oficial mantiene dentista_id NULL; las copias editables
-- pertenecen a un dentista específico.

ALTER TABLE public.dentistas
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS telefono_display TEXT,
  ADD COLUMN IF NOT EXISTS direccion TEXT,
  ADD COLUMN IF NOT EXISTS ciudad TEXT DEFAULT 'Lima',
  ADD COLUMN IF NOT EXISTS pais TEXT DEFAULT 'PE',
  ADD COLUMN IF NOT EXISTS moneda TEXT NOT NULL DEFAULT 'PEN'
    CHECK (moneda IN ('PEN', 'USD', 'EUR')),
  ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free'
    CHECK (plan IN ('free', 'pro')),
  ADD COLUMN IF NOT EXISTS suscripcion_estado TEXT NOT NULL DEFAULT 'activo'
    CHECK (suscripcion_estado IN ('activo', 'cancelado', 'expirado')),
  ADD COLUMN IF NOT EXISTS suscripcion_expiracion TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS onboarding_completo BOOLEAN NOT NULL DEFAULT false;

-- LEGACY: plan, suscripcion_estado y suscripcion_expiracion se conservan por
-- compatibilidad con datos existentes, pero no participan en autorización.
-- La fuente única del estado comercial es public.suscripciones.estado, leída
-- mediante public.obtener_acceso_suscripcion(UUID). La eliminación física se
-- difiere hasta una migración de limpieza con respaldo y revisión explícita.

ALTER TABLE public.cotizaciones_tracker
  ADD COLUMN IF NOT EXISTS canal_origen TEXT NOT NULL DEFAULT 'telegram_bot'
    CHECK (canal_origen IN ('telegram_bot', 'mini_app', 'whatsapp', 'api'));

ALTER TABLE public.catalogo_servicios
  ADD COLUMN IF NOT EXISTS dentista_id UUID
    REFERENCES public.dentistas(id) ON DELETE CASCADE;

-- El código oficial es único en la plantilla, pero cada dentista puede editar
-- su propia copia sin colisionar con otros tenants.
ALTER TABLE public.catalogo_servicios
  DROP CONSTRAINT IF EXISTS catalogo_servicios_codigo_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_catalogo_dentista_codigo
  ON public.catalogo_servicios(dentista_id, codigo)
  WHERE dentista_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_catalogo_by_dentista
  ON public.catalogo_servicios(dentista_id, activo);

CREATE INDEX IF NOT EXISTS idx_cotizaciones_canal
  ON public.cotizaciones_tracker(canal_origen);

COMMENT ON COLUMN public.catalogo_servicios.dentista_id IS
  'NULL = plantilla global; UUID = catálogo editable del dentista.';

CREATE OR REPLACE FUNCTION public.clonar_catalogo_para_dentista(p_dentista_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.dentistas WHERE id = p_dentista_id
  ) THEN
    RAISE EXCEPTION 'Dentista no encontrado: %', p_dentista_id;
  END IF;

  INSERT INTO public.catalogo_servicios (
    dentista_id, codigo, nombre_servicio, categoria,
    costo_insumos_base, costo_fijo_sillon, margen_ganancia_sugerido,
    precio_venta_base, activo, codigo_cdt, descripcion_comercial,
    costo_laboratorio, permite_descuento, origen_catalogo
  )
  SELECT
    p_dentista_id, codigo, nombre_servicio, categoria,
    costo_insumos_base, costo_fijo_sillon, margen_ganancia_sugerido,
    precio_venta_base, activo, codigo_cdt, descripcion_comercial,
    costo_laboratorio, permite_descuento, origen_catalogo
  FROM public.catalogo_servicios
  WHERE dentista_id IS NULL
    AND activo = true
  ON CONFLICT (dentista_id, codigo) WHERE dentista_id IS NOT NULL DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.clonar_catalogo_para_dentista(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clonar_catalogo_para_dentista(UUID) TO service_role;

COMMENT ON FUNCTION public.clonar_catalogo_para_dentista(UUID) IS
  'Clona la plantilla global activa al catálogo editable de un dentista.';
