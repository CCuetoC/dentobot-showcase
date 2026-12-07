-- Eliminar duplicados de políticas de denegación que ya estaban presentes.
-- La migración de baseline conserva una sola política por rol y operación,
-- evitando avisos de rendimiento sin cambiar el acceso efectivo.

DO $$
DECLARE
  policy_record record;
BEGIN
  FOR policy_record IN
    SELECT *
    FROM (
      VALUES
        ('ai_usage_events'::text, 'deny_public_ai_usage_events'::text),
        ('openai_usage_daily'::text, 'deny_public_openai_usage_daily'::text),
        ('pagos'::text, 'deny_public_pagos'::text),
        ('suscripciones'::text, 'deny_public_suscripciones'::text),
        ('telegram_webhook_updates'::text, 'deny_public_telegram_webhook_updates'::text)
    ) AS duplicate_policies(table_name, policy_name)
  LOOP
    IF to_regclass(format('public.%s', policy_record.table_name)) IS NOT NULL THEN
      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON public.%I',
        policy_record.policy_name,
        policy_record.table_name
      );
    END IF;
  END LOOP;
END;
$$;
