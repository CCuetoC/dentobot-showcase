-- DentoBot: políticas RLS explícitas y reintentos seguros del webhook.

ALTER TABLE public.telegram_webhook_updates
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'processed', 'failed')),
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error TEXT;

-- Hasta integrar Supabase Auth con dentistas, ningún cliente público puede
-- leer o escribir datos. service_role continúa operando por bypass de RLS.
DROP POLICY IF EXISTS deny_anon_dentistas ON public.dentistas;
CREATE POLICY deny_anon_dentistas ON public.dentistas
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_anon_catalogo_servicios ON public.catalogo_servicios;
CREATE POLICY deny_anon_catalogo_servicios ON public.catalogo_servicios
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_anon_cotizaciones_tracker ON public.cotizaciones_tracker;
CREATE POLICY deny_anon_cotizaciones_tracker ON public.cotizaciones_tracker
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_anon_telegram_webhook_updates ON public.telegram_webhook_updates;
CREATE POLICY deny_anon_telegram_webhook_updates ON public.telegram_webhook_updates
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
