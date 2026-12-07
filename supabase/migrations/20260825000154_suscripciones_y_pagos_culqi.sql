-- Suscripciones y pagos: base agnóstica del proveedor, con Culqi como
-- integración inicial. El contador de prueba se deriva de cotizaciones
-- emitidas (estado = confirmado), no de solicitudes ni borradores.

CREATE TABLE IF NOT EXISTS public.suscripciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE CASCADE,
    estado TEXT NOT NULL CHECK (estado IN ('trial', 'activa', 'vencida', 'cancelada', 'impaga')) DEFAULT 'trial',
    proveedor TEXT CHECK (proveedor IS NULL OR proveedor IN ('culqi')),
    proveedor_cliente_id TEXT,
    proveedor_suscripcion_id TEXT,
    periodo TEXT CHECK (periodo IS NULL OR periodo IN ('mensual', 'anual')),
    fecha_inicio TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_fin TIMESTAMPTZ,
    limite_prueba_cotizaciones INTEGER NOT NULL DEFAULT 30 CHECK (limite_prueba_cotizaciones > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_suscripciones_dentista_actual
  ON public.suscripciones(dentista_id)
  WHERE estado IN ('trial', 'activa', 'impaga');

CREATE INDEX IF NOT EXISTS idx_suscripciones_dentista_estado
  ON public.suscripciones(dentista_id, estado);

CREATE TABLE IF NOT EXISTS public.pagos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE CASCADE,
    suscripcion_id UUID REFERENCES public.suscripciones(id) ON DELETE SET NULL,
    proveedor TEXT NOT NULL CHECK (proveedor IN ('culqi')),
    proveedor_pago_id TEXT,
    proveedor_evento_id TEXT,
    metodo TEXT NOT NULL CHECK (metodo IN ('tarjeta', 'yape')),
    periodo TEXT CHECK (periodo IS NULL OR periodo IN ('mensual', 'anual')),
    monto NUMERIC(12,2) NOT NULL CHECK (monto >= 0),
    moneda TEXT NOT NULL CHECK (moneda IN ('PEN', 'USD')),
    estado TEXT NOT NULL CHECK (estado IN ('pendiente', 'aprobado', 'rechazado', 'reembolsado')) DEFAULT 'pendiente',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pagos_proveedor_evento
  ON public.pagos(proveedor, proveedor_evento_id)
  WHERE proveedor_evento_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pagos_proveedor_pago
  ON public.pagos(proveedor, proveedor_pago_id)
  WHERE proveedor_pago_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pagos_dentista_created
  ON public.pagos(dentista_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.set_suscripciones_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_suscripciones_updated_at ON public.suscripciones;
CREATE TRIGGER tr_suscripciones_updated_at
BEFORE UPDATE ON public.suscripciones
FOR EACH ROW EXECUTE FUNCTION public.set_suscripciones_updated_at();

DROP TRIGGER IF EXISTS tr_pagos_updated_at ON public.pagos;
CREATE TRIGGER tr_pagos_updated_at
BEFORE UPDATE ON public.pagos
FOR EACH ROW EXECUTE FUNCTION public.set_suscripciones_updated_at();

-- Inicializa el trial únicamente para tenants existentes. Los nuevos tenants
-- se inicializan en el servicio, después de crearse de forma idempotente.
INSERT INTO public.suscripciones (dentista_id, estado)
SELECT d.id, 'trial'
FROM public.dentistas AS d
WHERE NOT EXISTS (
  SELECT 1 FROM public.suscripciones AS s WHERE s.dentista_id = d.id
)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.obtener_acceso_suscripcion(p_dentista_id UUID)
RETURNS TABLE (
  permitido BOOLEAN,
  motivo TEXT,
  estado TEXT,
  cotizaciones_emitidas BIGINT,
  limite_prueba INTEGER,
  fecha_fin TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_suscripcion public.suscripciones%ROWTYPE;
  v_emitidas BIGINT;
BEGIN
  SELECT * INTO v_suscripcion
  FROM public.suscripciones
  WHERE dentista_id = p_dentista_id
    AND estado IN ('trial', 'activa', 'impaga')
  ORDER BY created_at DESC
  LIMIT 1;

  SELECT COUNT(*) INTO v_emitidas
  FROM public.cotizaciones_tracker
  WHERE dentista_id = p_dentista_id AND estado = 'confirmado';

  IF v_suscripcion.id IS NULL THEN
    RETURN QUERY SELECT false, 'sin_suscripcion', NULL::TEXT, v_emitidas, 30, NULL::TIMESTAMPTZ;
  ELSIF v_suscripcion.estado = 'activa'
    AND (v_suscripcion.fecha_fin IS NULL OR v_suscripcion.fecha_fin > now()) THEN
    RETURN QUERY SELECT true, 'suscripcion_activa', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSIF v_suscripcion.estado = 'impaga' THEN
    RETURN QUERY SELECT false, 'pago_pendiente', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSIF v_suscripcion.estado = 'trial' AND v_emitidas < v_suscripcion.limite_prueba_cotizaciones THEN
    RETURN QUERY SELECT true, 'prueba_activa', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  ELSE
    RETURN QUERY SELECT false, 'prueba_agotada', v_suscripcion.estado, v_emitidas,
      v_suscripcion.limite_prueba_cotizaciones, v_suscripcion.fecha_fin;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_acceso_suscripcion(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_acceso_suscripcion(UUID) TO service_role;

COMMENT ON TABLE public.suscripciones IS 'Estado comercial por dentista; el trial se consume por cotizaciones emitidas.';
COMMENT ON TABLE public.pagos IS 'Eventos financieros mínimos e idempotentes de la pasarela; no almacena credenciales ni datos sensibles de tarjeta.';
