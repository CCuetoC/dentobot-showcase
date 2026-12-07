-- Fase 3: autorización y reclamo atómicos del trial, más onboarding idempotente.
--
-- Esta migración representa la definición ya aplicada en el proyecto remoto
-- con el mismo nombre lógico. No modifica el historial remoto ni reejecuta
-- datos históricos; permite que una instalación local reproduzca el contrato.

CREATE OR REPLACE FUNCTION public.obtener_o_crear_dentista_onboarding(
  p_id_telegram BIGINT,
  p_nombre TEXT,
  p_clinica TEXT DEFAULT 'Consultorio Dental'
)
RETURNS SETOF public.dentistas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_dentista public.dentistas%ROWTYPE;
  v_nombre TEXT;
  v_clinica TEXT;
BEGIN
  IF p_id_telegram IS NULL OR p_id_telegram <= 0 THEN
    RAISE EXCEPTION 'id_telegram inválido';
  END IF;

  v_nombre := COALESCE(NULLIF(btrim(p_nombre), ''), 'Dr(a). Odontólogo');
  v_clinica := COALESCE(NULLIF(btrim(p_clinica), ''), 'Consultorio Dental');

  -- Serializa únicamente las altas/reparaciones del mismo chat de Telegram.
  -- Así dos /start simultáneos no pueden crear dos tenants, trials o catálogos.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id_telegram::TEXT, 0));

  SELECT d.*
  INTO v_dentista
  FROM public.dentistas AS d
  WHERE d.id_telegram = p_id_telegram
  FOR UPDATE;

  IF v_dentista.id IS NULL THEN
    INSERT INTO public.dentistas (id_telegram, nombre, clinica)
    VALUES (p_id_telegram, v_nombre, v_clinica)
    RETURNING * INTO v_dentista;
  END IF;

  -- Cada paso pertenece a la misma transacción. Si catálogo o suscripción
  -- fallan, tampoco queda creado un tenant parcialmente inicializado.
  PERFORM public.clonar_catalogo_para_dentista(v_dentista.id);

  -- Solo se crea el trial cuando no existe ningún historial comercial. Una
  -- suscripción vencida/cancelada no se transforma silenciosamente en trial.
  IF NOT EXISTS (
    SELECT 1
    FROM public.suscripciones AS s
    WHERE s.dentista_id = v_dentista.id
  ) THEN
    INSERT INTO public.suscripciones (
      dentista_id,
      estado,
      limite_prueba_cotizaciones
    )
    VALUES (v_dentista.id, 'trial', 30);
  END IF;

  UPDATE public.dentistas AS d
  SET onboarding_completo = true
  WHERE d.id = v_dentista.id
  RETURNING d.* INTO v_dentista;

  RETURN NEXT v_dentista;
END;
$function$;

COMMENT ON FUNCTION public.obtener_o_crear_dentista_onboarding(BIGINT, TEXT, TEXT) IS
  'Crea o verifica de forma idempotente el tenant, su catálogo y su trial. Solo service_role.';

CREATE OR REPLACE FUNCTION public.reclamar_cotizacion_emision_v3(
  p_cotizacion_id UUID,
  p_dentista_id UUID,
  p_intento_id UUID
)
RETURNS TABLE (
  resultado TEXT,
  cotizaciones_confirmadas BIGINT,
  emisiones_reservadas BIGINT,
  limite_prueba INTEGER,
  estado_suscripcion TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_cotizacion public.cotizaciones_tracker%ROWTYPE;
  v_suscripcion public.suscripciones%ROWTYPE;
  v_confirmadas BIGINT := 0;
  v_reservadas BIGINT := 0;
  v_limite INTEGER := 30;
  v_filas INTEGER;
BEGIN
  IF p_cotizacion_id IS NULL OR p_dentista_id IS NULL OR p_intento_id IS NULL THEN
    RETURN QUERY SELECT
      'error_acceso'::TEXT,
      0::BIGINT,
      0::BIGINT,
      30::INTEGER,
      NULL::TEXT;
    RETURN;
  END IF;

  -- Primero se bloquea la cotización para que un retry del mismo callback no
  -- pueda interpretar un estado intermedio como una nueva emisión.
  SELECT ct.*
  INTO v_cotizacion
  FROM public.cotizaciones_tracker AS ct
  WHERE ct.id = p_cotizacion_id
    AND ct.dentista_id = p_dentista_id
  FOR UPDATE;

  IF v_cotizacion.id IS NULL THEN
    RETURN QUERY SELECT
      'sin_acceso'::TEXT,
      0::BIGINT,
      0::BIGINT,
      30::INTEGER,
      NULL::TEXT;
    RETURN;
  END IF;

  IF v_cotizacion.estado NOT IN ('pendiente', 'corrigiendo')
    OR v_cotizacion.emision_estado <> 'pendiente'
    OR v_cotizacion.emision_en_proceso THEN
    RETURN QUERY SELECT
      'ya_en_proceso'::TEXT,
      0::BIGINT,
      0::BIGINT,
      30::INTEGER,
      NULL::TEXT;
    RETURN;
  END IF;

  -- La fila comercial es la autoridad de esta decisión. El bloqueo evita que
  -- dos emisiones simultáneas superen juntas el límite del trial.
  SELECT s.*
  INTO v_suscripcion
  FROM public.suscripciones AS s
  WHERE s.dentista_id = p_dentista_id
  ORDER BY s.created_at DESC, s.updated_at DESC, s.id DESC
  LIMIT 1
  FOR UPDATE;

  IF v_suscripcion.id IS NULL THEN
    RETURN QUERY SELECT
      'sin_acceso'::TEXT,
      0::BIGINT,
      0::BIGINT,
      30::INTEGER,
      NULL::TEXT;
    RETURN;
  END IF;

  v_limite := COALESCE(v_suscripcion.limite_prueba_cotizaciones, 30);

  SELECT
    COUNT(*) FILTER (WHERE ct.estado = 'confirmado')::BIGINT,
    COUNT(*) FILTER (
      WHERE ct.emision_estado IN ('emitiendo', 'entregado', 'entrega_incierta')
    )::BIGINT
  INTO v_confirmadas, v_reservadas
  FROM public.cotizaciones_tracker AS ct
  WHERE ct.dentista_id = p_dentista_id
    AND ct.id <> p_cotizacion_id;

  IF v_suscripcion.estado = 'exenta' THEN
    NULL;
  ELSIF v_suscripcion.estado = 'activa'
    AND (v_suscripcion.fecha_fin IS NULL OR v_suscripcion.fecha_fin > now()) THEN
    NULL;
  ELSIF v_suscripcion.estado = 'trial' THEN
    IF v_confirmadas + v_reservadas >= v_limite THEN
      RETURN QUERY SELECT
        'prueba_agotada'::TEXT,
        v_confirmadas,
        v_reservadas,
        v_limite,
        v_suscripcion.estado;
      RETURN;
    END IF;
  ELSE
    RETURN QUERY SELECT
      'sin_acceso'::TEXT,
      v_confirmadas,
      v_reservadas,
      v_limite,
      v_suscripcion.estado;
    RETURN;
  END IF;

  UPDATE public.cotizaciones_tracker AS ct
  SET emision_en_proceso = true,
      emision_iniciada_at = now(),
      emision_intento_id = p_intento_id,
      emision_estado = 'emitiendo'
  WHERE ct.id = p_cotizacion_id
    AND ct.dentista_id = p_dentista_id
    AND ct.estado IN ('pendiente', 'corrigiendo')
    AND ct.emision_estado = 'pendiente'
    AND NOT ct.emision_en_proceso;

  GET DIAGNOSTICS v_filas = ROW_COUNT;
  IF v_filas = 0 THEN
    RETURN QUERY SELECT
      'ya_en_proceso'::TEXT,
      v_confirmadas,
      v_reservadas,
      v_limite,
      v_suscripcion.estado;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    'reclamada'::TEXT,
    v_confirmadas,
    v_reservadas,
    v_limite,
    v_suscripcion.estado;
END;
$function$;

COMMENT ON FUNCTION public.reclamar_cotizacion_emision_v3(UUID, UUID, UUID) IS
  'Autoriza y reclama una emisión de trial de forma atómica; solo service_role.';

REVOKE ALL ON FUNCTION public.obtener_o_crear_dentista_onboarding(BIGINT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reclamar_cotizacion_emision_v3(UUID, UUID, UUID)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.obtener_o_crear_dentista_onboarding(BIGINT, TEXT, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.reclamar_cotizacion_emision_v3(UUID, UUID, UUID)
  TO service_role;
