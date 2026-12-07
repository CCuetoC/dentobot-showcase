-- Corrige la ambigüedad entre el parámetro de salida y la columna intentos.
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
  UPDATE public.telegram_webhook_updates AS u
  SET status = CASE WHEN u.intentos >= 3 THEN 'dead_letter' ELSE 'failed' END,
      last_error = left(p_error, 1000)
  WHERE u.update_id = p_update_id
    AND u.status = 'processing'
  RETURNING u.status, u.intentos;
END;
$function$;

REVOKE ALL ON FUNCTION public.registrar_fallo_update_telegram(BIGINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_fallo_update_telegram(BIGINT, TEXT) TO service_role;
