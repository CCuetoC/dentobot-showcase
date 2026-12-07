-- DentoBot: primera RPC administrativa de KPIs comerciales agregados.
--
-- La función es de lectura y no expone pacientes, audios, nombres ni JSON de
-- cotizaciones. Usa los estados internos de la base de datos: Mercado Pago
-- normaliza el estado externo `approved` a pagos.estado = `aprobado`.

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
BEGIN
  IF p_desde IS NULL OR p_hasta IS NULL OR p_desde >= p_hasta THEN
    RAISE EXCEPTION 'El intervalo de métricas debe cumplir p_desde < p_hasta'
      USING ERRCODE = '22023';
  END IF;

  WITH
  tenants_comerciales AS (
    SELECT d.id, d.fecha_registro, d.rol_acceso
    FROM public.dentistas AS d
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.suscripciones AS s
      WHERE s.dentista_id = d.id
        AND s.estado = 'exenta'
    )
  ),
  tenants_exentos AS (
    SELECT d.id
    FROM public.dentistas AS d
    WHERE EXISTS (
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
  cotizaciones_confirmadas_periodo AS (
    SELECT ct.dentista_id, ct.fecha_creacion
    FROM public.cotizaciones_tracker AS ct
    INNER JOIN tenants_comerciales AS tc ON tc.id = ct.dentista_id
    WHERE ct.estado = 'confirmado'
      AND ct.fecha_creacion >= p_desde
      AND ct.fecha_creacion < p_hasta
  ),
  cotizaciones_confirmadas_todas AS (
    SELECT ct.dentista_id, MIN(ct.fecha_creacion) AS primer_pdf_at,
      COUNT(*)::BIGINT AS confirmadas
    FROM public.cotizaciones_tracker AS ct
    INNER JOIN tenants_comerciales AS tc ON tc.id = ct.dentista_id
    WHERE ct.estado = 'confirmado'
    GROUP BY ct.dentista_id
  ),
  pagos_comerciales_periodo AS (
    SELECT p.estado, p.moneda, p.monto
    FROM public.pagos AS p
    INNER JOIN tenants_comerciales AS tc ON tc.id = p.dentista_id
    WHERE p.created_at >= p_desde
      AND p.created_at < p_hasta
  ),
  primeros_pagos AS (
    SELECT p.dentista_id, MIN(p.created_at) AS primer_pago_at
    FROM public.pagos AS p
    INNER JOIN tenants_comerciales AS tc ON tc.id = p.dentista_id
    WHERE p.estado = 'aprobado'
      AND p.moneda = 'PEN'
    GROUP BY p.dentista_id
  ),
  ia_periodo AS (
    SELECT e.estado, e.total_tokens, e.segundos_audio
    FROM public.ai_usage_events AS e
    INNER JOIN tenants_comerciales AS tc ON tc.id = e.dentista_id
    WHERE e.created_at >= p_desde
      AND e.created_at < p_hasta
  )
  SELECT jsonb_build_object(
    'periodo', jsonb_build_object(
      'desde', p_desde,
      'hasta_exclusivo', p_hasta,
      'zona_horaria', 'America/Lima'
    ),
    'cuentas', jsonb_build_object(
      'comerciales', (SELECT COUNT(*)::BIGINT FROM tenants_comerciales),
      'exentas', (SELECT COUNT(*)::BIGINT FROM tenants_exentos),
      'administradoras_con_tenant', (
        SELECT COUNT(*)::BIGINT
        FROM tenants_comerciales
        WHERE rol_acceso = 'admin'
      )
    ),
    'cotizaciones', jsonb_build_object(
      'confirmadas_en_periodo', (
        SELECT COUNT(*)::BIGINT FROM cotizaciones_confirmadas_periodo
      ),
      'tenants_con_uso_en_periodo', (
        SELECT COUNT(DISTINCT dentista_id)::BIGINT
        FROM cotizaciones_confirmadas_periodo
      ),
      'primer_pdf_en_periodo', (
        SELECT COUNT(*)::BIGINT
        FROM cotizaciones_confirmadas_todas
        WHERE primer_pdf_at >= p_desde
          AND primer_pdf_at < p_hasta
      ),
      'trial_activo', (
        SELECT COUNT(*)::BIGINT
        FROM suscripciones_actuales AS sa
        INNER JOIN tenants_comerciales AS tc ON tc.id = sa.dentista_id
        LEFT JOIN cotizaciones_confirmadas_todas AS cct
          ON cct.dentista_id = sa.dentista_id
        WHERE sa.estado = 'trial'
          AND COALESCE(cct.confirmadas, 0) < sa.limite_prueba_cotizaciones
      ),
      'trial_agotado', (
        SELECT COUNT(*)::BIGINT
        FROM suscripciones_actuales AS sa
        INNER JOIN tenants_comerciales AS tc ON tc.id = sa.dentista_id
        LEFT JOIN cotizaciones_confirmadas_todas AS cct
          ON cct.dentista_id = sa.dentista_id
        WHERE sa.estado = 'trial'
          AND COALESCE(cct.confirmadas, 0) >= sa.limite_prueba_cotizaciones
      )
    ),
    'pagos', jsonb_build_object(
      'aprobados_en_pen', (
        SELECT COUNT(*)::BIGINT
        FROM pagos_comerciales_periodo
        WHERE estado = 'aprobado' AND moneda = 'PEN'
      ),
      'ingresos_aprobados_pen', (
        SELECT COALESCE(SUM(monto) FILTER (WHERE estado = 'aprobado' AND moneda = 'PEN'), 0)::NUMERIC
        FROM pagos_comerciales_periodo
      ),
      'reembolsados_en_pen', (
        SELECT COUNT(*)::BIGINT
        FROM pagos_comerciales_periodo
        WHERE estado = 'reembolsado' AND moneda = 'PEN'
      ),
      'reembolsos_pen', (
        SELECT COALESCE(SUM(monto) FILTER (WHERE estado = 'reembolsado' AND moneda = 'PEN'), 0)::NUMERIC
        FROM pagos_comerciales_periodo
      ),
      'pendientes', (
        SELECT COUNT(*)::BIGINT
        FROM pagos_comerciales_periodo
        WHERE estado = 'pendiente'
      ),
      'rechazados', (
        SELECT COUNT(*)::BIGINT
        FROM pagos_comerciales_periodo
        WHERE estado = 'rechazado'
      ),
      'dias_hasta_primer_pago_promedio', (
        SELECT ROUND(AVG(
          (
            (fp.primer_pago_at AT TIME ZONE 'America/Lima')::DATE
            - (tc.fecha_registro AT TIME ZONE 'America/Lima')::DATE
          )::NUMERIC
        ), 2)
        FROM primeros_pagos AS fp
        INNER JOIN tenants_comerciales AS tc ON tc.id = fp.dentista_id
        WHERE fp.primer_pago_at >= p_desde
          AND fp.primer_pago_at < p_hasta
      )
    ),
    'ia', jsonb_build_object(
      'solicitudes_en_periodo', (SELECT COUNT(*)::BIGINT FROM ia_periodo),
      'solicitudes_completadas', (
        SELECT COUNT(*)::BIGINT FROM ia_periodo WHERE estado = 'completed'
      ),
      'tokens_totales', (
        SELECT COALESCE(SUM(total_tokens), 0)::BIGINT FROM ia_periodo
      ),
      'segundos_audio', (
        SELECT COALESCE(SUM(segundos_audio), 0)::BIGINT FROM ia_periodo
      ),
      'costo_usd_global_en_periodo', (
        SELECT COALESCE(SUM(oud.costo_usd), 0)::NUMERIC
        FROM public.openai_usage_daily AS oud
        WHERE oud.fecha_inicio < p_hasta
          AND oud.fecha_fin > p_desde
      ),
      'costo_usd_atribuible_por_tenant', NULL,
      'contribucion_parcial_pen', NULL,
      'contribucion_disponible', FALSE,
      'nota', 'El costo OpenAI disponible es global en USD; no existe todavía una atribución por tenant/cotización ni un tipo de cambio persistido. No se presenta como margen neto.'
    ),
    'operacion', jsonb_build_object(
      'telegram_webhooks_fallidos', (
        SELECT COUNT(*)::BIGINT
        FROM public.telegram_webhook_updates
        WHERE received_at >= p_desde
          AND received_at < p_hasta
          AND status IN ('failed', 'dead_letter')
      ),
      'telegram_webhooks_dead_letter', (
        SELECT COUNT(*)::BIGINT
        FROM public.telegram_webhook_updates
        WHERE received_at >= p_desde
          AND received_at < p_hasta
          AND status = 'dead_letter'
      ),
      'pases_por_vencer_7_dias', (
        SELECT COUNT(*)::BIGINT
        FROM suscripciones_actuales AS sa
        INNER JOIN tenants_comerciales AS tc ON tc.id = sa.dentista_id
        WHERE sa.estado = 'activa'
          AND sa.fecha_fin > now()
          AND sa.fecha_fin <= now() + INTERVAL '7 days'
      ),
      'webhooks_mercadopago_fallidos', NULL,
      'nota_webhooks_mercadopago', 'No se persiste todavía una tabla de entregas del webhook de Mercado Pago; este indicador queda no disponible hasta instrumentar ese evento.'
    )
  )
  INTO v_resultado;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_kpis_comerciales_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_kpis_comerciales_dentobot(TIMESTAMPTZ, TIMESTAMPTZ)
  TO service_role;

COMMENT ON FUNCTION public.obtener_kpis_comerciales_dentobot(TIMESTAMPTZ, TIMESTAMPTZ) IS
  'KPIs comerciales agregados para administración. Excluye cuentas con suscripciones.estado = exenta, no expone datos clínicos y solo acepta ejecución service_role.';
