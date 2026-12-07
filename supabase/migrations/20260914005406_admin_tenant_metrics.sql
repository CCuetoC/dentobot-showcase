-- Métricas administrativas por tenant (usuario/consultorio).
--
-- Este contrato conserva al tenant como dimensión estable y deja explícito que
-- todavía no existe una entidad centro_dental en el modelo. Cuando el producto
-- incorpore centros, podrá añadirse esa dimensión sin cambiar las métricas
-- básicas ni exponer datos clínicos.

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
  IF p_desde IS NULL OR p_hasta IS NULL OR p_desde >= p_hasta THEN
    RAISE EXCEPTION 'El intervalo de métricas debe cumplir p_desde < p_hasta'
      USING ERRCODE = '22023';
  END IF;

  WITH
  tenants_comerciales AS (
    SELECT d.id, d.nombre, d.clinica, d.fecha_registro, d.rol_acceso
    FROM public.dentistas AS d
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.suscripciones AS s
      WHERE s.dentista_id = d.id
        AND s.estado = 'exenta'
    )
  ),
  suscripciones_actuales AS (
    SELECT DISTINCT ON (s.dentista_id)
      s.dentista_id,
      s.estado,
      s.limite_prueba_cotizaciones,
      s.fecha_fin
    FROM public.suscripciones AS s
    ORDER BY s.dentista_id, s.created_at DESC, s.updated_at DESC, s.id DESC
  ),
  cotizaciones_periodo AS (
    SELECT
      ct.dentista_id,
      COUNT(*)::BIGINT AS confirmadas,
      MIN(ct.fecha_creacion) AS primera_en_periodo
    FROM public.cotizaciones_tracker AS ct
    INNER JOIN tenants_comerciales AS tc ON tc.id = ct.dentista_id
    WHERE ct.estado = 'confirmado'
      AND ct.fecha_creacion >= p_desde
      AND ct.fecha_creacion < p_hasta
    GROUP BY ct.dentista_id
  ),
  cotizaciones_historicas AS (
    SELECT
      ct.dentista_id,
      COUNT(*)::BIGINT AS confirmadas,
      MIN(ct.fecha_creacion) AS primer_pdf_at
    FROM public.cotizaciones_tracker AS ct
    INNER JOIN tenants_comerciales AS tc ON tc.id = ct.dentista_id
    WHERE ct.estado = 'confirmado'
    GROUP BY ct.dentista_id
  ),
  pagos_periodo AS (
    SELECT
      p.dentista_id,
      COUNT(*) FILTER (
        WHERE p.estado = 'aprobado' AND p.moneda = 'PEN'
      )::BIGINT AS aprobados_pen,
      COALESCE(SUM(p.monto) FILTER (
        WHERE p.estado = 'aprobado' AND p.moneda = 'PEN'
      ), 0)::NUMERIC AS ingresos_aprobados_pen,
      COUNT(*) FILTER (
        WHERE p.estado = 'reembolsado' AND p.moneda = 'PEN'
      )::BIGINT AS reembolsados_pen,
      COALESCE(SUM(p.monto) FILTER (
        WHERE p.estado = 'reembolsado' AND p.moneda = 'PEN'
      ), 0)::NUMERIC AS reembolsos_pen,
      COUNT(*) FILTER (WHERE p.estado = 'pendiente')::BIGINT AS pendientes,
      COUNT(*) FILTER (WHERE p.estado = 'rechazado')::BIGINT AS rechazados
    FROM public.pagos AS p
    INNER JOIN tenants_comerciales AS tc ON tc.id = p.dentista_id
    WHERE p.created_at >= p_desde
      AND p.created_at < p_hasta
    GROUP BY p.dentista_id
  ),
  primeros_pagos AS (
    SELECT
      p.dentista_id,
      MIN(p.created_at) FILTER (
        WHERE p.estado = 'aprobado' AND p.moneda = 'PEN'
      ) AS primer_pago_at
    FROM public.pagos AS p
    INNER JOIN tenants_comerciales AS tc ON tc.id = p.dentista_id
    GROUP BY p.dentista_id
  ),
  ia_periodo AS (
    SELECT
      e.dentista_id,
      COUNT(*)::BIGINT AS solicitudes,
      COUNT(*) FILTER (WHERE e.estado = 'completed')::BIGINT AS completadas,
      COALESCE(SUM(e.total_tokens), 0)::BIGINT AS tokens,
      COALESCE(SUM(e.segundos_audio), 0)::BIGINT AS segundos_audio,
      COALESCE(SUM(e.caracteres_entrada), 0)::BIGINT AS caracteres_entrada
    FROM public.ai_usage_events AS e
    INNER JOIN tenants_comerciales AS tc ON tc.id = e.dentista_id
    WHERE e.created_at >= p_desde
      AND e.created_at < p_hasta
    GROUP BY e.dentista_id
  ),
  filas AS (
    SELECT
      tc.id AS tenant_id,
      tc.nombre,
      tc.clinica,
      tc.rol_acceso,
      tc.fecha_registro,
      COALESCE(sa.estado, 'sin_suscripcion') AS estado_comercial,
      sa.fecha_fin,
      sa.limite_prueba_cotizaciones,
      COALESCE(ch.confirmadas, 0)::BIGINT AS cotizaciones_confirmadas_historicas,
      ch.primer_pdf_at,
      COALESCE(cp.confirmadas, 0)::BIGINT AS cotizaciones_confirmadas_en_periodo,
      (cp.dentista_id IS NOT NULL)::BOOLEAN AS tuvo_actividad_en_periodo,
      COALESCE(pp.aprobados_pen, 0)::BIGINT AS pagos_aprobados_pen,
      COALESCE(pp.ingresos_aprobados_pen, 0)::NUMERIC AS ingresos_aprobados_pen,
      COALESCE(pp.reembolsados_pen, 0)::BIGINT AS pagos_reembolsados_pen,
      COALESCE(pp.reembolsos_pen, 0)::NUMERIC AS reembolsos_pen,
      COALESCE(pp.pendientes, 0)::BIGINT AS pagos_pendientes,
      COALESCE(pp.rechazados, 0)::BIGINT AS pagos_rechazados,
      fp.primer_pago_at,
      CASE
        WHEN fp.primer_pago_at IS NULL THEN NULL
        ELSE (
          (fp.primer_pago_at AT TIME ZONE 'America/Lima')::DATE
          - (tc.fecha_registro AT TIME ZONE 'America/Lima')::DATE
        )::BIGINT
      END AS dias_hasta_primer_pago,
      COALESCE(ip.solicitudes, 0)::BIGINT AS ia_solicitudes,
      COALESCE(ip.completadas, 0)::BIGINT AS ia_solicitudes_completadas,
      COALESCE(ip.tokens, 0)::BIGINT AS ia_tokens,
      COALESCE(ip.segundos_audio, 0)::BIGINT AS ia_segundos_audio,
      COALESCE(ip.caracteres_entrada, 0)::BIGINT AS ia_caracteres_entrada
    FROM tenants_comerciales AS tc
    LEFT JOIN suscripciones_actuales AS sa ON sa.dentista_id = tc.id
    LEFT JOIN cotizaciones_periodo AS cp ON cp.dentista_id = tc.id
    LEFT JOIN cotizaciones_historicas AS ch ON ch.dentista_id = tc.id
    LEFT JOIN pagos_periodo AS pp ON pp.dentista_id = tc.id
    LEFT JOIN primeros_pagos AS fp ON fp.dentista_id = tc.id
    LEFT JOIN ia_periodo AS ip ON ip.dentista_id = tc.id
  )
  SELECT jsonb_build_object(
    'periodo', jsonb_build_object(
      'desde', p_desde,
      'hasta_exclusivo', p_hasta,
      'zona_horaria', 'America/Lima'
    ),
    'dimension', jsonb_build_object(
      'tipo', 'tenant',
      'clave', 'tenant_id',
      'centro_dental_disponible', FALSE,
      'nota', 'Cada fila representa un usuario/consultorio. La dimensión centro_dental queda reservada para una futura entidad explícita; no se infiere desde el nombre de la clínica.'
    ),
    'resumen', jsonb_build_object(
      'usuarios_comerciales', (SELECT COUNT(*)::BIGINT FROM filas),
      'usuarios_con_actividad', (
        SELECT COUNT(*)::BIGINT FROM filas WHERE tuvo_actividad_en_periodo
      ),
      'cotizaciones_confirmadas', (
        SELECT COALESCE(SUM(cotizaciones_confirmadas_en_periodo), 0)::BIGINT FROM filas
      ),
      'ingresos_aprobados_pen', (
        SELECT COALESCE(SUM(ingresos_aprobados_pen), 0)::NUMERIC FROM filas
      ),
      'pagos_aprobados_pen', (
        SELECT COALESCE(SUM(pagos_aprobados_pen), 0)::BIGINT FROM filas
      )
    ),
    'usuarios', COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'tenant_id', f.tenant_id,
            'nombre', f.nombre,
            'clinica', f.clinica,
            'rol_acceso', f.rol_acceso,
            'estado_comercial', f.estado_comercial,
            'fecha_registro', f.fecha_registro,
            'fecha_fin', f.fecha_fin,
            'limite_prueba_cotizaciones', f.limite_prueba_cotizaciones,
            'cotizaciones_confirmadas_historicas', f.cotizaciones_confirmadas_historicas,
            'primer_pdf_at', f.primer_pdf_at,
            'cotizaciones_confirmadas_en_periodo', f.cotizaciones_confirmadas_en_periodo,
            'tuvo_actividad_en_periodo', f.tuvo_actividad_en_periodo,
            'pagos_aprobados_pen', f.pagos_aprobados_pen,
            'ingresos_aprobados_pen', f.ingresos_aprobados_pen,
            'pagos_reembolsados_pen', f.pagos_reembolsados_pen,
            'reembolsos_pen', f.reembolsos_pen,
            'pagos_pendientes', f.pagos_pendientes,
            'pagos_rechazados', f.pagos_rechazados,
            'primer_pago_at', f.primer_pago_at,
            'dias_hasta_primer_pago', f.dias_hasta_primer_pago,
            'ia_solicitudes', f.ia_solicitudes,
            'ia_solicitudes_completadas', f.ia_solicitudes_completadas,
            'ia_tokens', f.ia_tokens,
            'ia_segundos_audio', f.ia_segundos_audio,
            'ia_caracteres_entrada', f.ia_caracteres_entrada,
            'centro_id', NULL,
            'centro_nombre', NULL
          )
          ORDER BY f.clinica NULLS LAST, f.nombre, f.tenant_id
        )
        FROM filas AS f
      ),
      '[]'::JSONB
    )
  )
  INTO v_resultado;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  TO service_role;

COMMENT ON FUNCTION public.obtener_kpis_por_tenant_dentobot(TIMESTAMPTZ, TIMESTAMPTZ) IS
  'Métricas administrativas por tenant/usuario. Excluye cuentas exentas, no expone datos clínicos y reserva centro_id para una futura dimensión de centros dentales. Solo service_role.';
