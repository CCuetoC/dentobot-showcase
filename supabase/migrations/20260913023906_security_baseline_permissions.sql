-- DentoBot: baseline reproducible de seguridad para tablas y RPC internas.
--
-- El backend usa exclusivamente service_role. anon y authenticated no son
-- clientes autorizados de estas tablas. RLS se mantiene como defensa en
-- profundidad aunque las operaciones normales no pasen por el Data API.

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'dentistas',
    'catalogo_servicios',
    'cotizaciones_tracker',
    'telegram_webhook_updates',
    'ai_usage_events',
    'openai_usage_daily',
    'suscripciones',
    'pagos',
    'mercadopago_payment_intents',
    'ambiguous_clinical_requests',
    'dentalink_catalog_audit'
  ] LOOP
    IF to_regclass(format('public.%s', table_name)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role', table_name);
    END IF;
  END LOOP;
END;
$$;

-- Las tablas internas deben expresar explícitamente su denegación para que
-- el estado sea visible también a los asesores de seguridad de Supabase.
DO $$
DECLARE
  table_name text;
  policy_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'telegram_webhook_updates',
    'ai_usage_events',
    'openai_usage_daily',
    'suscripciones',
    'pagos',
    'mercadopago_payment_intents',
    'ambiguous_clinical_requests',
    'dentalink_catalog_audit'
  ] LOOP
    IF to_regclass(format('public.%s', table_name)) IS NOT NULL THEN
      policy_name := format('deny_public_%s', table_name);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, table_name);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
        policy_name,
        table_name
      );
    END IF;
  END LOOP;
END;
$$;

-- La aplicación de pagos es una RPC interna del webhook. Mantenerla en
-- public no la convierte en una API pública: solo service_role puede ejecutarla.
REVOKE ALL ON FUNCTION public.aplicar_pago_prepago(
  UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aplicar_pago_prepago(
  UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT
) TO service_role;

ALTER FUNCTION public.aplicar_pago_prepago(
  UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT
) SET search_path = public, pg_temp;

DO $$
BEGIN
  IF to_regprocedure('public.set_mp_payment_intent_updated_at()') IS NOT NULL THEN
    EXECUTE 'ALTER FUNCTION public.set_mp_payment_intent_updated_at() SET search_path = public, pg_temp';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.aplicar_pago_prepago(
  UUID, TEXT, TEXT, NUMERIC, TEXT, TEXT
) IS
  'RPC interna del webhook de Mercado Pago; EXECUTE exclusivo para service_role.';
