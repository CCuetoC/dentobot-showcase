REVOKE EXECUTE ON FUNCTION public.reclamar_cotizacion_emision(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.liberar_cotizacion_emision(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.obtener_acceso_suscripcion(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reclamar_cotizacion_emision(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.liberar_cotizacion_emision(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.obtener_acceso_suscripcion(UUID) TO service_role;
