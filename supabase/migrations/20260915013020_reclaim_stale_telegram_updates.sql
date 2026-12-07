-- Permite recuperar un update cuyo proceso murió después de ser reclamado.
-- El lease evita confundir una ejecución concurrente viva con un bloqueo.

ALTER TABLE public.telegram_webhook_updates
  ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ;

COMMENT ON COLUMN public.telegram_webhook_updates.processing_started_at IS
  'Inicio del lease de procesamiento; un estado processing vencido puede reclamarse una vez más hasta el máximo de intentos.';

UPDATE public.telegram_webhook_updates
SET processing_started_at = received_at
WHERE status = 'processing'
  AND processing_started_at IS NULL;

CREATE OR REPLACE FUNCTION public.reclamar_update_telegram(p_update_id BIGINT)
RETURNS TABLE (reclamado BOOLEAN, dead_letter BOOLEAN, intentos INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_update public.telegram_webhook_updates%ROWTYPE;
  v_inserted_count INTEGER;
  v_processing_started_at TIMESTAMPTZ;
BEGIN
  INSERT INTO public.telegram_webhook_updates (
    update_id,
    status,
    intentos,
    last_error,
    processing_started_at
  )
  VALUES (p_update_id, 'processing', 1, NULL, now())
  ON CONFLICT (update_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
  IF v_inserted_count = 1 THEN
    RETURN QUERY SELECT true, false, 1;
    RETURN;
  END IF;

  SELECT * INTO v_update
  FROM public.telegram_webhook_updates
  WHERE update_id = p_update_id
  FOR UPDATE;

  IF v_update.status IN ('processed', 'dead_letter') THEN
    RETURN QUERY SELECT false, v_update.status = 'dead_letter', v_update.intentos;
  ELSIF v_update.status = 'processing' THEN
    v_processing_started_at := COALESCE(v_update.processing_started_at, v_update.received_at);

    IF v_processing_started_at > now() - INTERVAL '15 minutes' THEN
      RETURN QUERY SELECT false, false, v_update.intentos;
    ELSIF v_update.intentos < 3 THEN
      UPDATE public.telegram_webhook_updates
      SET status = 'processing',
          intentos = v_update.intentos + 1,
          last_error = NULL,
          processed_at = NULL,
          processing_started_at = now()
      WHERE update_id = p_update_id;
      RETURN QUERY SELECT true, false, v_update.intentos + 1;
    ELSE
      UPDATE public.telegram_webhook_updates
      SET status = 'dead_letter',
          processing_started_at = NULL
      WHERE update_id = p_update_id;
      RETURN QUERY SELECT false, true, v_update.intentos;
    END IF;
  ELSIF v_update.status = 'failed' AND v_update.intentos < 3 THEN
    UPDATE public.telegram_webhook_updates
    SET status = 'processing',
        intentos = v_update.intentos + 1,
        last_error = NULL,
        processed_at = NULL,
        processing_started_at = now()
    WHERE update_id = p_update_id;
    RETURN QUERY SELECT true, false, v_update.intentos + 1;
  ELSE
    UPDATE public.telegram_webhook_updates
    SET status = 'dead_letter',
        processing_started_at = NULL
    WHERE update_id = p_update_id;
    RETURN QUERY SELECT false, true, v_update.intentos;
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.registrar_fallo_update_telegram(
  p_update_id BIGINT,
  p_error TEXT
)
RETURNS TABLE (status TEXT, intentos INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE public.telegram_webhook_updates AS u
  SET status = CASE WHEN u.intentos >= 3 THEN 'dead_letter' ELSE 'failed' END,
      last_error = left(p_error, 1000),
      processing_started_at = NULL
  WHERE u.update_id = p_update_id
    AND u.status = 'processing'
  RETURNING u.status, u.intentos;
END;
$function$;

REVOKE ALL ON FUNCTION public.reclamar_update_telegram(BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reclamar_update_telegram(BIGINT) TO service_role;

REVOKE ALL ON FUNCTION public.registrar_fallo_update_telegram(BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_fallo_update_telegram(BIGINT, TEXT) TO service_role;
