-- Endurece el ledger sin abrirlo al Data API. RLS sigue siendo denegación
-- predeterminada; esta política explícita deja documentado el rechazo para
-- los roles de cliente y evita una falsa lectura de "tabla sin política".
CREATE POLICY mp_prepago_concesiones_deny_client_roles
  ON public.mercadopago_prepago_concesiones
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Las consultas administrativas y la revocación filtran por tenant.
CREATE INDEX IF NOT EXISTS idx_mp_prepago_concesiones_dentista
  ON public.mercadopago_prepago_concesiones(dentista_id);

-- El trigger no debe depender del search_path de la sesión que lo invoque.
CREATE OR REPLACE FUNCTION public.set_mp_prepago_concesion_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
