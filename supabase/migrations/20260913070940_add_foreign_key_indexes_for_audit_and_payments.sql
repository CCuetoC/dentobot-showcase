-- Indexes for foreign-key columns that participate in audit lookups and
-- referential-integrity checks. Keep this migration additive: no existing
-- index or data is removed.

CREATE INDEX IF NOT EXISTS idx_dentalink_audit_global_service_id
  ON public.dentalink_catalog_audit (global_service_id);

CREATE INDEX IF NOT EXISTS idx_dentalink_audit_reviewed_by
  ON public.dentalink_catalog_audit (reviewed_by);

CREATE INDEX IF NOT EXISTS idx_dentalink_audit_tenant_service_id
  ON public.dentalink_catalog_audit (tenant_service_id);

CREATE INDEX IF NOT EXISTS idx_mp_payment_intents_suscripcion_id
  ON public.mercadopago_payment_intents (suscripcion_id);
