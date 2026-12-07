-- DentoBot: limitar reintentos del webhook y reclamar updates de forma atómica.

ALTER TABLE public.telegram_webhook_updates
  ADD COLUMN IF NOT EXISTS intentos INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.telegram_webhook_updates
  DROP CONSTRAINT IF EXISTS telegram_webhook_updates_status_check;

ALTER TABLE public.telegram_webhook_updates
  ADD CONSTRAINT telegram_webhook_updates_status_check
  CHECK (status IN ('processing', 'processed', 'failed', 'dead_letter'));

ALTER TABLE public.telegram_webhook_updates
  ADD CONSTRAINT telegram_webhook_updates_intentos_check
  CHECK (intentos BETWEEN 1 AND 3);

CREATE OR REPLACE FUNCTION public.reclamar_update_telegram(p_update_id BIGINT)
RETURNS TABLE (reclamado BOOLEAN, dead_letter BOOLEAN, intentos INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_update public.telegram_webhook_updates%ROWTYPE;
BEGIN
  INSERT INTO public.telegram_webhook_updates (update_id, status, intentos, last_error)
  VALUES (p_update_id, 'processing', 1, NULL)
  ON CONFLICT (update_id) DO NOTHING;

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

CREATE OR REPLACE FUNCTION public.registrar_fallo_update_telegram(
  p_update_id BIGINT,
  p_error TEXT
)
RETURNS TABLE (status TEXT, intentos INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE public.telegram_webhook_updates
  SET status = CASE WHEN intentos >= 3 THEN 'dead_letter' ELSE 'failed' END,
      last_error = left(p_error, 1000)
  WHERE update_id = p_update_id
    AND status = 'processing'
  RETURNING telegram_webhook_updates.status, telegram_webhook_updates.intentos;
END;
$function$;

REVOKE ALL ON FUNCTION public.reclamar_update_telegram(BIGINT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.registrar_fallo_update_telegram(BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reclamar_update_telegram(BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION public.registrar_fallo_update_telegram(BIGINT, TEXT) TO service_role;
