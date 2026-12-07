-- Phase 3a: client-side checkout idempotency.
-- The key is intentionally scoped to a tenant so one browser operation cannot
-- collide with another tenant's purchase. A NULL value preserves the rollout
-- path for older Mini App clients that do not send the header yet.
ALTER TABLE public.mercadopago_payment_intents
  ADD COLUMN IF NOT EXISTS checkout_idempotency_key TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.mercadopago_payment_intents'::regclass
      AND conname = 'mercadopago_payment_intents_checkout_key_length_check'
  ) THEN
    ALTER TABLE public.mercadopago_payment_intents
      ADD CONSTRAINT mercadopago_payment_intents_checkout_key_length_check
      CHECK (
        checkout_idempotency_key IS NULL
        OR checkout_idempotency_key ~ '^[A-Za-z0-9._:-]{1,128}$'
      );
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_mp_payment_intents_checkout_key
  ON public.mercadopago_payment_intents (dentista_id, checkout_idempotency_key)
  WHERE checkout_idempotency_key IS NOT NULL;

COMMENT ON COLUMN public.mercadopago_payment_intents.checkout_idempotency_key IS
  'Clave opaca de la operación de checkout enviada por la Mini App; única por tenant y reutilizable solo para reintentar la misma compra.';
