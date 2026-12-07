-- Límites persistentes para operaciones costosas del panel.
-- No se mezcla con ai_usage_events: estas filas solo mantienen contadores
-- pequeños por tenant y operación, sin almacenar prompts, pacientes ni pagos.
CREATE TABLE IF NOT EXISTS public.operational_rate_limit_buckets (
  dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE CASCADE,
  operacion TEXT NOT NULL CHECK (
    operacion IN ('checkout_preference', 'quotation_pdf', 'custom_catalog_write')
  ),
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  window_count INTEGER NOT NULL DEFAULT 0 CHECK (window_count >= 0),
  day_started_at DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Lima')::DATE),
  day_count INTEGER NOT NULL DEFAULT 0 CHECK (day_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (dentista_id, operacion)
);

ALTER TABLE public.operational_rate_limit_buckets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.operational_rate_limit_buckets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.operational_rate_limit_buckets TO service_role;

CREATE OR REPLACE FUNCTION public.consumir_limite_operacion(
  p_dentista_id UUID,
  p_operacion TEXT
)
RETURNS TABLE (
  allowed BOOLEAN,
  reason TEXT,
  window_remaining INTEGER,
  daily_remaining INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rol_acceso TEXT;
  v_es_admin BOOLEAN;
  v_limite_ventana INTEGER;
  v_limite_dia INTEGER;
  v_hoy_lima DATE := (now() AT TIME ZONE 'America/Lima')::DATE;
  v_ahora TIMESTAMPTZ := now();
  v_window_started_at TIMESTAMPTZ;
  v_window_count INTEGER;
  v_day_started_at DATE;
  v_day_count INTEGER;
BEGIN
  IF p_dentista_id IS NULL OR p_operacion NOT IN (
    'checkout_preference', 'quotation_pdf', 'custom_catalog_write'
  ) THEN
    RAISE EXCEPTION 'OPERACION_RATE_LIMIT_INVALIDA' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_dentista_id::TEXT || ':' || p_operacion, 0)
  );

  SELECT d.rol_acceso
    INTO v_rol_acceso
  FROM public.dentistas AS d
  WHERE d.id = p_dentista_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DENTISTA_NO_ENCONTRADO' USING ERRCODE = 'P0002';
  END IF;

  v_es_admin := v_rol_acceso = 'admin';
  CASE p_operacion
    WHEN 'checkout_preference' THEN
      v_limite_ventana := CASE WHEN v_es_admin THEN 15 ELSE 5 END;
      v_limite_dia := CASE WHEN v_es_admin THEN 60 ELSE 20 END;
    WHEN 'quotation_pdf' THEN
      v_limite_ventana := CASE WHEN v_es_admin THEN 30 ELSE 10 END;
      v_limite_dia := CASE WHEN v_es_admin THEN 200 ELSE 50 END;
    WHEN 'custom_catalog_write' THEN
      v_limite_ventana := CASE WHEN v_es_admin THEN 30 ELSE 10 END;
      v_limite_dia := CASE WHEN v_es_admin THEN 200 ELSE 50 END;
  END CASE;

  INSERT INTO public.operational_rate_limit_buckets (dentista_id, operacion)
  VALUES (p_dentista_id, p_operacion)
  ON CONFLICT (dentista_id, operacion) DO NOTHING;

  SELECT b.window_started_at, b.window_count, b.day_started_at, b.day_count
    INTO v_window_started_at, v_window_count, v_day_started_at, v_day_count
  FROM public.operational_rate_limit_buckets AS b
  WHERE b.dentista_id = p_dentista_id
    AND b.operacion = p_operacion
  FOR UPDATE;

  IF v_window_started_at <= v_ahora - INTERVAL '10 minutes' THEN
    v_window_started_at := v_ahora;
    v_window_count := 0;
  END IF;

  IF v_day_started_at <> v_hoy_lima THEN
    v_day_started_at := v_hoy_lima;
    v_day_count := 0;
  END IF;

  IF v_window_count >= v_limite_ventana THEN
    UPDATE public.operational_rate_limit_buckets
    SET window_started_at = v_window_started_at,
        window_count = v_window_count,
        day_started_at = v_day_started_at,
        day_count = v_day_count,
        updated_at = v_ahora
    WHERE dentista_id = p_dentista_id AND operacion = p_operacion;

    RETURN QUERY SELECT false, 'window_limit', 0,
      GREATEST(v_limite_dia - v_day_count, 0);
    RETURN;
  END IF;

  IF v_day_count >= v_limite_dia THEN
    UPDATE public.operational_rate_limit_buckets
    SET window_started_at = v_window_started_at,
        window_count = v_window_count,
        day_started_at = v_day_started_at,
        day_count = v_day_count,
        updated_at = v_ahora
    WHERE dentista_id = p_dentista_id AND operacion = p_operacion;

    RETURN QUERY SELECT false, 'daily_limit',
      GREATEST(v_limite_ventana - v_window_count, 0), 0;
    RETURN;
  END IF;

  v_window_count := v_window_count + 1;
  v_day_count := v_day_count + 1;

  UPDATE public.operational_rate_limit_buckets
  SET window_started_at = v_window_started_at,
      window_count = v_window_count,
      day_started_at = v_day_started_at,
      day_count = v_day_count,
      updated_at = v_ahora
  WHERE dentista_id = p_dentista_id AND operacion = p_operacion;

  RETURN QUERY SELECT true, NULL::TEXT,
    GREATEST(v_limite_ventana - v_window_count, 0),
    GREATEST(v_limite_dia - v_day_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.consumir_limite_operacion(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consumir_limite_operacion(UUID, TEXT)
  TO service_role;

COMMENT ON TABLE public.operational_rate_limit_buckets IS
  'Contadores pequeños por tenant para proteger checkout, PDF y escrituras de catálogo; no contiene datos clínicos ni financieros.';

COMMENT ON FUNCTION public.consumir_limite_operacion(UUID, TEXT) IS
  'Aplica límites operativos por tenant y día Lima con bloqueo transaccional; solo service_role.';
