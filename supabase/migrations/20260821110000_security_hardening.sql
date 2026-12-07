-- DentoBot: endurecimiento de permisos para funciones internas.
-- Las tablas permanecen con RLS sin políticas públicas: el bot usa service_role.

REVOKE ALL ON FUNCTION public.clonar_catalogo_para_dentista(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.clonar_catalogo_para_dentista(UUID) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clonar_catalogo_para_dentista(UUID) TO service_role;

-- `rls_auto_enable()` is installed by the Supabase platform in some
-- environments, but it is not part of the local application history.
-- Preserve the hardening when it exists without making a fresh local reset
-- depend on a platform-managed object.
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC';
    EXECUTE 'REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM anon, authenticated';
  END IF;
END;
$$;

ALTER FUNCTION public.set_updated_at()
  SET search_path = public;
