-- Política explícita de denegación para que el asesor de Supabase y el
-- esquema documenten el contrato: solo el backend service_role usa la tabla.
CREATE POLICY "operational_rate_limits_deny_public_roles"
  ON public.operational_rate_limit_buckets
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);
