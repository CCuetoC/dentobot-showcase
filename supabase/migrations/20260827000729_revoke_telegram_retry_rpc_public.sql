-- Los RPC de reclamación solo son invocados por las Edge Functions con service_role.
-- Revocar el privilegio heredado de PUBLIC evita exponer funciones SECURITY DEFINER
-- a los roles anon/authenticated mediante el Data API.
REVOKE ALL ON FUNCTION public.reclamar_update_telegram(BIGINT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.registrar_fallo_update_telegram(BIGINT, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reclamar_update_telegram(BIGINT) TO service_role;
GRANT EXECUTE ON FUNCTION public.registrar_fallo_update_telegram(BIGINT, TEXT) TO service_role;
