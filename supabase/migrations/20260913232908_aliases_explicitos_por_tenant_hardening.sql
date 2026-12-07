-- Endurecimiento inmediato de la tabla de aliases.
-- La tabla nunca se expone a clientes; estas políticas documentan además la
-- denegación explícita y el índice cubre la FK compuesta del servicio.

CREATE INDEX IF NOT EXISTS idx_catalogo_servicios_aliases_service_tenant
  ON public.catalogo_servicios_aliases (servicio_id, dentista_id);

DROP POLICY IF EXISTS deny_anon_catalogo_servicios_aliases
  ON public.catalogo_servicios_aliases;
CREATE POLICY deny_anon_catalogo_servicios_aliases
  ON public.catalogo_servicios_aliases
  FOR ALL TO anon
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS deny_authenticated_catalogo_servicios_aliases
  ON public.catalogo_servicios_aliases;
CREATE POLICY deny_authenticated_catalogo_servicios_aliases
  ON public.catalogo_servicios_aliases
  FOR ALL TO authenticated
  USING (false)
  WITH CHECK (false);
