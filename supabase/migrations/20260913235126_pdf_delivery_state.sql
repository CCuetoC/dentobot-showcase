-- Fase 4: estados persistentes para evitar duplicar entregas de PDF.
--
-- El estado comercial de la cotización (pendiente/confirmado/...) se conserva
-- por compatibilidad. emision_estado representa el estado técnico de la
-- entrega y permite distinguir un fallo antes de Telegram de una entrega que
-- pudo haber sido aceptada por Telegram pero cuyo registro posterior falló.

ALTER TABLE public.cotizaciones_tracker
  ADD COLUMN IF NOT EXISTS emision_intento_id UUID,
  ADD COLUMN IF NOT EXISTS emision_estado TEXT NOT NULL DEFAULT 'pendiente',
  ADD COLUMN IF NOT EXISTS pdf_telegram_message_id BIGINT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'cotizaciones_tracker_emision_estado_check'
      AND conrelid = 'public.cotizaciones_tracker'::regclass
  ) THEN
    ALTER TABLE public.cotizaciones_tracker
      ADD CONSTRAINT cotizaciones_tracker_emision_estado_check
      CHECK (emision_estado IN (
        'pendiente',
        'emitiendo',
        'entregado',
        'entrega_incierta',
        'confirmado'
      ));
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_cotizaciones_emision_estado
  ON public.cotizaciones_tracker(dentista_id, emision_estado, emision_iniciada_at);

-- Variante nueva y compatible: el intento queda vinculado a una UUID opaca
-- generada por el servidor de Telegram. Los estados inciertos nunca se
-- recuperan automáticamente por expiración del lease.
CREATE OR REPLACE FUNCTION public.reclamar_cotizacion_emision_v2(
  p_cotizacion_id UUID,
  p_dentista_id UUID,
  p_intento_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_filas INTEGER;
BEGIN
  IF p_intento_id IS NULL THEN
    RAISE EXCEPTION 'emision_intento_id no puede ser NULL';
  END IF;

  UPDATE public.cotizaciones_tracker
  SET emision_en_proceso = true,
      emision_iniciada_at = now(),
      emision_intento_id = p_intento_id,
      emision_estado = 'emitiendo'
  WHERE id = p_cotizacion_id
    AND dentista_id = p_dentista_id
    AND estado IN ('pendiente', 'corrigiendo')
    AND emision_estado = 'pendiente'
    AND (
      emision_en_proceso = false
      OR emision_iniciada_at IS NULL
      OR emision_iniciada_at < now() - interval '10 minutes'
    );

  GET DIAGNOSTICS v_filas = ROW_COUNT;
  RETURN v_filas > 0;
END;
$function$;

-- Solo se libera una emisión que falló antes de intentar entregar el archivo.
CREATE OR REPLACE FUNCTION public.liberar_cotizacion_emision_v2(
  p_cotizacion_id UUID,
  p_dentista_id UUID,
  p_intento_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_filas INTEGER;
BEGIN
  UPDATE public.cotizaciones_tracker
  SET emision_en_proceso = false,
      emision_iniciada_at = NULL,
      emision_intento_id = NULL,
      emision_estado = 'pendiente'
  WHERE id = p_cotizacion_id
    AND dentista_id = p_dentista_id
    AND emision_intento_id = p_intento_id
    AND emision_estado = 'emitiendo';

  GET DIAGNOSTICS v_filas = ROW_COUNT;
  RETURN v_filas > 0;
END;
$function$;

-- Telegram confirmó la entrega. Este paso se persiste antes de marcar la
-- cotización como confirmada, para que un fallo posterior no permita una
-- reemisión automática.
CREATE OR REPLACE FUNCTION public.registrar_entrega_cotizacion(
  p_cotizacion_id UUID,
  p_dentista_id UUID,
  p_intento_id UUID,
  p_pdf_telegram_message_id BIGINT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_filas INTEGER;
BEGIN
  IF p_pdf_telegram_message_id IS NULL OR p_pdf_telegram_message_id <= 0 THEN
    RAISE EXCEPTION 'pdf_telegram_message_id debe ser positivo';
  END IF;

  UPDATE public.cotizaciones_tracker
  SET pdf_telegram_message_id = p_pdf_telegram_message_id,
      emision_en_proceso = false,
      emision_iniciada_at = NULL,
      emision_estado = 'entregado'
  WHERE id = p_cotizacion_id
    AND dentista_id = p_dentista_id
    AND emision_intento_id = p_intento_id
    AND emision_estado = 'emitiendo';

  GET DIAGNOSTICS v_filas = ROW_COUNT;
  RETURN v_filas > 0;
END;
$function$;

-- Marca la cotización como emitida después de que el message_id ya quedó
-- persistido. También sirve para reconciliar entrega_incierta después de
-- verificar manualmente el chat.
CREATE OR REPLACE FUNCTION public.confirmar_entrega_cotizacion(
  p_cotizacion_id UUID,
  p_dentista_id UUID,
  p_intento_id UUID,
  p_pdf_telegram_message_id BIGINT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_filas INTEGER;
BEGIN
  IF p_pdf_telegram_message_id IS NULL OR p_pdf_telegram_message_id <= 0 THEN
    RAISE EXCEPTION 'pdf_telegram_message_id debe ser positivo';
  END IF;

  UPDATE public.cotizaciones_tracker
  SET pdf_telegram_message_id = p_pdf_telegram_message_id,
      estado = 'confirmado',
      emision_en_proceso = false,
      emision_iniciada_at = NULL,
      emision_estado = 'confirmado'
  WHERE id = p_cotizacion_id
    AND dentista_id = p_dentista_id
    AND emision_intento_id = p_intento_id
    AND emision_estado IN ('entrega_incierta', 'entregado');

  GET DIAGNOSTICS v_filas = ROW_COUNT;
  RETURN v_filas > 0;
END;
$function$;

-- Si Telegram pudo aceptar el archivo pero falló la escritura posterior, se
-- conserva el intento y se bloquea cualquier reemisión automática. El
-- message_id es opcional porque un timeout puede ocurrir antes de recibirlo.
CREATE OR REPLACE FUNCTION public.marcar_entrega_cotizacion_incierta(
  p_cotizacion_id UUID,
  p_dentista_id UUID,
  p_intento_id UUID,
  p_pdf_telegram_message_id BIGINT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_filas INTEGER;
BEGIN
  UPDATE public.cotizaciones_tracker
  SET pdf_telegram_message_id = COALESCE(
        p_pdf_telegram_message_id,
        pdf_telegram_message_id
      ),
      emision_en_proceso = false,
      emision_iniciada_at = NULL,
      emision_estado = 'entrega_incierta'
  WHERE id = p_cotizacion_id
    AND dentista_id = p_dentista_id
    AND emision_intento_id = p_intento_id
    AND emision_estado = 'emitiendo';

  GET DIAGNOSTICS v_filas = ROW_COUNT;
  RETURN v_filas > 0;
END;
$function$;

REVOKE ALL ON FUNCTION public.reclamar_cotizacion_emision_v2(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.liberar_cotizacion_emision_v2(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.registrar_entrega_cotizacion(UUID, UUID, UUID, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirmar_entrega_cotizacion(UUID, UUID, UUID, BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marcar_entrega_cotizacion_incierta(UUID, UUID, UUID, BIGINT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reclamar_cotizacion_emision_v2(UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.liberar_cotizacion_emision_v2(UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.registrar_entrega_cotizacion(UUID, UUID, UUID, BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION public.confirmar_entrega_cotizacion(UUID, UUID, UUID, BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION public.marcar_entrega_cotizacion_incierta(UUID, UUID, UUID, BIGINT) TO service_role;
