ALTER FUNCTION public.set_suscripciones_updated_at()
  SET search_path = public;

REVOKE ALL ON FUNCTION public.obtener_acceso_suscripcion(UUID) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_acceso_suscripcion(UUID) TO service_role;

-- Estas tablas son de servidor. No se exponen a clientes anónimos ni a una
-- futura sesión autenticada hasta definir el modelo de roles administrativo.
ALTER TABLE public.suscripciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_anon_suscripciones ON public.suscripciones;
CREATE POLICY deny_anon_suscripciones ON public.suscripciones
  FOR ALL TO anon USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_authenticated_suscripciones ON public.suscripciones;
CREATE POLICY deny_authenticated_suscripciones ON public.suscripciones
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_anon_pagos ON public.pagos;
CREATE POLICY deny_anon_pagos ON public.pagos
  FOR ALL TO anon USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_authenticated_pagos ON public.pagos;
CREATE POLICY deny_authenticated_pagos ON public.pagos
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
