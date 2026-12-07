-- Modelo de intención para pases prepago de Mercado Pago Preference API.
-- No almacena datos de tarjeta; la referencia externa es opaca y resoluble
-- únicamente desde el backend.
CREATE TABLE IF NOT EXISTS public.mercadopago_payment_intents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE CASCADE,
    suscripcion_id UUID NOT NULL REFERENCES public.suscripciones(id) ON DELETE RESTRICT,
    plan_id TEXT NOT NULL CHECK (plan_id IN ('pass_1m', 'pass_3m', 'pass_6m', 'pass_1y')),
    dias_pase INTEGER NOT NULL CHECK (dias_pase IN (30, 90, 180, 365)),
    monto NUMERIC(12,2) NOT NULL CHECK (monto >= 0),
    moneda TEXT NOT NULL CHECK (moneda = 'PEN'),
    estado TEXT NOT NULL CHECK (estado IN ('pendiente', 'aprobado', 'rechazado', 'cancelado', 'reembolsado')) DEFAULT 'pendiente',
    external_reference TEXT NOT NULL UNIQUE,
    preference_id TEXT,
    payment_id TEXT UNIQUE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mp_payment_intents_dentista_created
  ON public.mercadopago_payment_intents(dentista_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mp_payment_intents_preference
  ON public.mercadopago_payment_intents(preference_id)
  WHERE preference_id IS NOT NULL;

ALTER TABLE public.mercadopago_payment_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mercadopago_payment_intents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.mercadopago_payment_intents TO service_role;

CREATE OR REPLACE FUNCTION public.set_mp_payment_intent_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_mp_payment_intents_updated_at ON public.mercadopago_payment_intents;
CREATE TRIGGER tr_mp_payment_intents_updated_at
BEFORE UPDATE ON public.mercadopago_payment_intents
FOR EACH ROW EXECUTE FUNCTION public.set_mp_payment_intent_updated_at();

COMMENT ON TABLE public.mercadopago_payment_intents IS
  'Intenciones server-side para pases prepago; no contiene datos de tarjetas.';
