-- Procedimientos personalizados por tenant.
-- No modifica la plantilla global ni concede acceso al Data API público.

ALTER TABLE public.catalogo_servicios
  DROP CONSTRAINT IF EXISTS catalogo_servicios_origen_catalogo_check;

ALTER TABLE public.catalogo_servicios
  ADD CONSTRAINT catalogo_servicios_origen_catalogo_check
  CHECK (origen_catalogo IN ('oficial', 'demo', 'legacy', 'custom'));

COMMENT ON COLUMN public.catalogo_servicios.origen_catalogo IS
  'Origen del registro: oficial, demo, legacy o custom creado por un tenant.';

CREATE OR REPLACE FUNCTION public.crear_servicio_catalogo_tenant(
  p_dentista_id UUID,
  p_nombre_servicio TEXT,
  p_categoria TEXT,
  p_precio_venta_base NUMERIC,
  p_descripcion_comercial TEXT,
  p_nombre_normalizado TEXT
)
RETURNS SETOF public.catalogo_servicios
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  servicio_existente public.catalogo_servicios;
  nombre_normalizado_existente TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_dentista_id::TEXT, 0));

  IF NOT EXISTS (SELECT 1 FROM public.dentistas WHERE id = p_dentista_id) THEN
    RAISE EXCEPTION 'TENANT_NOT_FOUND';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.catalogo_servicios
    WHERE dentista_id = p_dentista_id
      AND activo = true
      AND categoria = btrim(p_categoria)
  ) THEN
    RAISE EXCEPTION 'CATEGORY_NOT_FOUND';
  END IF;

  FOR servicio_existente IN
    SELECT * FROM public.catalogo_servicios
    WHERE dentista_id = p_dentista_id
  LOOP
    nombre_normalizado_existente := regexp_replace(
      translate(lower(btrim(servicio_existente.nombre_servicio)),
        'áéíóúüñ', 'aeiouun'),
      '[^[:alnum:]]+', ' ', 'g'
    );
    nombre_normalizado_existente := btrim(regexp_replace(nombre_normalizado_existente, '[[:space:]]+', ' ', 'g'));
    IF nombre_normalizado_existente = p_nombre_normalizado THEN
      RAISE EXCEPTION 'CATALOG_SERVICE_DUPLICATE';
    END IF;
  END LOOP;

  RETURN QUERY
  INSERT INTO public.catalogo_servicios (
    dentista_id, codigo, nombre_servicio, categoria,
    costo_insumos_base, costo_fijo_sillon, margen_ganancia_sugerido,
    precio_venta_base, activo, descripcion_comercial, costo_laboratorio,
    permite_descuento, origen_catalogo
  ) VALUES (
    p_dentista_id,
    'CUSTOM_' || replace(gen_random_uuid()::TEXT, '-', ''),
    btrim(p_nombre_servicio),
    btrim(p_categoria),
    0, 0, 0,
    p_precio_venta_base,
    true,
    NULLIF(btrim(p_descripcion_comercial), ''),
    0,
    true,
    'custom'
  )
  RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.actualizar_servicio_catalogo_tenant(
  p_dentista_id UUID,
  p_servicio_id UUID,
  p_nombre_servicio TEXT,
  p_categoria TEXT,
  p_precio_venta_base NUMERIC,
  p_descripcion_comercial TEXT,
  p_nombre_normalizado TEXT
)
RETURNS SETOF public.catalogo_servicios
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  servicio_existente public.catalogo_servicios;
  nombre_normalizado_existente TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_dentista_id::TEXT, 0));

  SELECT * INTO servicio_existente
  FROM public.catalogo_servicios
  WHERE id = p_servicio_id AND dentista_id = p_dentista_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CATALOG_SERVICE_NOT_FOUND'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.catalogo_servicios
    WHERE dentista_id = p_dentista_id
      AND activo = true
      AND categoria = btrim(p_categoria)
  ) THEN
    RAISE EXCEPTION 'CATEGORY_NOT_FOUND';
  END IF;

  FOR servicio_existente IN
    SELECT * FROM public.catalogo_servicios
    WHERE dentista_id = p_dentista_id AND id <> p_servicio_id
  LOOP
    nombre_normalizado_existente := regexp_replace(
      translate(lower(btrim(servicio_existente.nombre_servicio)),
        'áéíóúüñ', 'aeiouun'),
      '[^[:alnum:]]+', ' ', 'g'
    );
    nombre_normalizado_existente := btrim(regexp_replace(nombre_normalizado_existente, '[[:space:]]+', ' ', 'g'));
    IF nombre_normalizado_existente = p_nombre_normalizado THEN
      RAISE EXCEPTION 'CATALOG_SERVICE_DUPLICATE';
    END IF;
  END LOOP;

  RETURN QUERY
  UPDATE public.catalogo_servicios
  SET nombre_servicio = btrim(p_nombre_servicio),
      categoria = btrim(p_categoria),
      precio_venta_base = p_precio_venta_base,
      descripcion_comercial = NULLIF(btrim(p_descripcion_comercial), '')
  WHERE id = p_servicio_id AND dentista_id = p_dentista_id
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.crear_servicio_catalogo_tenant(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.actualizar_servicio_catalogo_tenant(UUID, UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crear_servicio_catalogo_tenant(UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.actualizar_servicio_catalogo_tenant(UUID, UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT) TO service_role;
