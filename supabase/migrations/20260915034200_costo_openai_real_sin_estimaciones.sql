-- DentoBot: el dashboard solo expone costos reales reportados por OpenAI.
--
-- Las funciones anteriores conservan la telemetría de tokens para uso interno,
-- pero este contrato administrativo no la devuelve por tenant ni la usa para
-- calcular costos. El importe visible proviene exclusivamente de filas
-- sincronizadas desde /v1/organization/costs.

ALTER TABLE public.openai_usage_daily
  ADD COLUMN IF NOT EXISTS moneda TEXT;

COMMENT ON COLUMN public.openai_usage_daily.moneda IS
  'Moneda reportada por OpenAI Costs API; los costos visibles del dashboard requieren USD.';

ALTER FUNCTION public.obtener_kpis_comerciales_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  RENAME TO obtener_kpis_comerciales_dentobot_con_telemetria;

ALTER FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  RENAME TO obtener_kpis_por_tenant_dentobot_con_telemetria;

REVOKE ALL ON FUNCTION public.obtener_kpis_comerciales_dentobot_con_telemetria(TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.obtener_kpis_por_tenant_dentobot_con_telemetria(TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.obtener_kpis_comerciales_dentobot(
  p_desde TIMESTAMPTZ,
  p_hasta TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_resultado JSONB;
  v_ia JSONB;
  v_costo_disponible BOOLEAN;
  v_costo_usd NUMERIC;
  v_ultima_sincronizacion TIMESTAMPTZ;
BEGIN
  v_resultado := public.obtener_kpis_comerciales_dentobot_con_telemetria(p_desde, p_hasta);

  SELECT
    COUNT(*) > 0,
    SUM(oud.costo_usd)::NUMERIC,
    MAX(oud.sincronizado_at)
  INTO v_costo_disponible, v_costo_usd, v_ultima_sincronizacion
  FROM public.openai_usage_daily AS oud
  WHERE oud.tipo_metrica = 'costs'
    AND oud.moneda = 'usd'
    AND oud.fecha_inicio < p_hasta
    AND oud.fecha_fin > p_desde;

  v_ia := COALESCE(v_resultado->'ia', '{}'::JSONB) - 'tokens_totales';
  v_ia := jsonb_set(
    v_ia,
    '{costo_usd_global_en_periodo}',
    COALESCE(to_jsonb(v_costo_usd), 'null'::JSONB),
    true
  );
  v_ia := jsonb_set(
    v_ia,
    '{costo_disponible}',
    to_jsonb(v_costo_disponible),
    true
  );
  v_ia := jsonb_set(
    v_ia,
    '{costo_ultima_sincronizacion_at}',
    COALESCE(to_jsonb(v_ultima_sincronizacion), 'null'::JSONB),
    true
  );
  v_ia := jsonb_set(
    v_ia,
    '{fuente_costo}',
    to_jsonb('OpenAI Costs API'::TEXT),
    true
  );
  v_ia := jsonb_set(
    v_ia,
    '{nota}',
    to_jsonb(
      'El costo mostrado es exclusivamente el importe reportado por OpenAI Costs API. No se calcula con tokens; si no hay sincronización en el período, se devuelve null.'::TEXT
    ),
    true
  );

  RETURN jsonb_set(v_resultado, '{ia}', v_ia, true);
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_kpis_comerciales_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_kpis_comerciales_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  TO service_role;

COMMENT ON FUNCTION public.obtener_kpis_comerciales_dentobot(TIMESTAMPTZ, TIMESTAMPTZ) IS
  'KPIs comerciales agregados. El costo IA visible proviene solo de OpenAI Costs API; tokens quedan como telemetría interna y no se convierten en costo.';

CREATE OR REPLACE FUNCTION public.obtener_kpis_por_tenant_dentobot(
  p_desde TIMESTAMPTZ,
  p_hasta TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_resultado JSONB;
  v_usuarios JSONB;
BEGIN
  v_resultado := public.obtener_kpis_por_tenant_dentobot_con_telemetria(p_desde, p_hasta);

  SELECT COALESCE(jsonb_agg(item - 'ia_tokens'), '[]'::JSONB)
  INTO v_usuarios
  FROM jsonb_array_elements(
    COALESCE(v_resultado->'usuarios', '[]'::JSONB)
  ) AS elementos(item);

  RETURN jsonb_set(v_resultado, '{usuarios}', v_usuarios, true);
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  TO service_role;

COMMENT ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ) IS
  'Métricas administrativas por tenant sin tokens ni costos derivados. La telemetría de IA permanece protegida y fuera del contrato comercial por usuario.';
