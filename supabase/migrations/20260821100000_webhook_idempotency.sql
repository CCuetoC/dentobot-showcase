-- DentoBot: idempotencia de actualizaciones recibidas desde Telegram.
-- Telegram puede reintentar un webhook si no recibe respuesta a tiempo.

CREATE TABLE IF NOT EXISTS public.telegram_webhook_updates (
  update_id BIGINT PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.telegram_webhook_updates IS
  'Registro de update_id de Telegram procesados para evitar duplicados.';

ALTER TABLE public.telegram_webhook_updates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.telegram_webhook_updates FROM PUBLIC;
