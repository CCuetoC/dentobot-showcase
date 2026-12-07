-- DentoBot: conservar tokens por tenant como telemetría administrativa.
-- Los tokens se muestran para diagnóstico y no se convierten en costos.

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
BEGIN
  v_resultado := public.obtener_kpis_por_tenant_dentobot_con_telemetria(p_desde, p_hasta);
  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  TO service_role;

COMMENT ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ) IS
  'Métricas administrativas por tenant/usuario. Conserva ia_tokens como telemetría protegida; nunca calcula costos con tokens. Solo service_role.';
