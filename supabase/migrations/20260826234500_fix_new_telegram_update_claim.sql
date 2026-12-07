-- Un update insertado en esta misma reclamación pertenece al procesamiento actual.
-- Solo un registro processing que ya existía debe tratarse como duplicado concurrente.
CREATE OR REPLACE FUNCTION public.reclamar_update_telegram(p_update_id BIGINT)
RETURNS TABLE (reclamado BOOLEAN, dead_letter BOOLEAN, intentos INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_update public.telegram_webhook_updates%ROWTYPE;
  v_inserted_count INTEGER;
BEGIN
  INSERT INTO public.telegram_webhook_updates (update_id, status, intentos, last_error)
  VALUES (p_update_id, 'processing', 1, NULL)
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

  IF v_update.status IN ('processed', 'processing', 'dead_letter') THEN
    RETURN QUERY SELECT false, v_update.status = 'dead_letter', v_update.intentos;
  ELSIF v_update.status = 'failed' AND v_update.intentos < 3 THEN
    UPDATE public.telegram_webhook_updates
    SET status = 'processing',
        intentos = v_update.intentos + 1,
        last_error = NULL,
        processed_at = NULL
    WHERE update_id = p_update_id;
    RETURN QUERY SELECT true, false, v_update.intentos + 1;
  ELSE
    UPDATE public.telegram_webhook_updates
    SET status = 'dead_letter'
    WHERE update_id = p_update_id;
    RETURN QUERY SELECT false, true, v_update.intentos;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.reclamar_update_telegram(BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reclamar_update_telegram(BIGINT) TO service_role;
