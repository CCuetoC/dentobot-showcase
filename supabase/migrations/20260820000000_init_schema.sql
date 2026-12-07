-- ==============================================================================
-- DentoBot: Esquema Relacional de Base de Datos (Supabase PostgreSQL)
-- Fecha: Agosto 2026
-- ==============================================================================

-- 1. EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. TABLA: DENTISTAS
CREATE TABLE IF NOT EXISTS public.dentistas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_telegram BIGINT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    clinica TEXT DEFAULT 'Consultorio Dental',
    telefono TEXT,
    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.dentistas IS 'Registro de odontólogos usuarios de DentoBot.';

-- 3. TABLA: CATALOGO_SERVICIOS (Full Cost Model)
CREATE TABLE IF NOT EXISTS public.catalogo_servicios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo TEXT UNIQUE NOT NULL,
    nombre_servicio TEXT NOT NULL,
    categoria TEXT DEFAULT 'General',
    costo_insumos_base NUMERIC(10,2) NOT NULL CHECK (costo_insumos_base >= 0),
    costo_fijo_sillon NUMERIC(10,2) NOT NULL CHECK (costo_fijo_sillon >= 0),
    margen_ganancia_sugerido NUMERIC(5,2) NOT NULL CHECK (margen_ganancia_sugerido >= 0),
    precio_venta_base NUMERIC(10,2) NOT NULL CHECK (precio_venta_base >= 0),
    activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.catalogo_servicios IS 'Catálogo de procedimientos y desglose de costos fijos y variables.';

-- 4. TABLA: COTIZACIONES_TRACKER
CREATE TABLE IF NOT EXISTS public.cotizaciones_tracker (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    telegram_message_id BIGINT NOT NULL,
    dentista_id UUID NOT NULL REFERENCES public.dentistas(id) ON DELETE CASCADE,
    datos_json JSONB NOT NULL,
    calculo_costos JSONB,
    estado TEXT NOT NULL CHECK (estado IN ('pendiente', 'confirmado', 'corrigiendo', 'cancelado')) DEFAULT 'pendiente',
    pdf_url TEXT,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cotizaciones_tracker IS 'Seguimiento de cotizaciones generadas y ciclo de edición interactivo.';

-- 5. ÍNDICES DE RENDIMIENTO
CREATE INDEX IF NOT EXISTS idx_dentistas_id_telegram ON public.dentistas(id_telegram);
CREATE INDEX IF NOT EXISTS idx_cotizaciones_telegram_msg ON public.cotizaciones_tracker(telegram_message_id);
CREATE INDEX IF NOT EXISTS idx_cotizaciones_dentista_estado ON public.cotizaciones_tracker(dentista_id, estado);
CREATE INDEX IF NOT EXISTS idx_catalogo_servicios_nombre ON public.catalogo_servicios(nombre_servicio);

-- 6. TRIGGER PARA ACTUALIZAR FECHA DE MODIFICACIÓN
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.fecha_actualizacion = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_cotizaciones_tracker_updated_at ON public.cotizaciones_tracker;
CREATE TRIGGER tr_cotizaciones_tracker_updated_at
BEFORE UPDATE ON public.cotizaciones_tracker
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- 7. SEED DATA INICIAL (Mercado Dental Peruano - Precios referenciales en PEN S/)
INSERT INTO public.catalogo_servicios (codigo, nombre_servicio, categoria, costo_insumos_base, costo_fijo_sillon, margen_ganancia_sugerido, precio_venta_base)
VALUES
    ('PROFILAXIS', 'Limpieza y Profilaxis Dental', 'Prevención', 15.00, 25.00, 0.50, 80.00),
    ('RESINA_SIMPLE', 'Curación con Resina Simple', 'Operatoria', 20.00, 30.00, 0.60, 100.00),
    ('RESINA_COMPUESTA', 'Curación con Resina Compuesta/Estética', 'Operatoria', 35.00, 40.00, 0.60, 150.00),
    ('BLANQUEAMIENTO', 'Blanqueamiento Dental LED (Sesión)', 'Estética', 60.00, 50.00, 0.70, 250.00),
    ('ENDO_UNI', 'Endodoncia Unirradicular', 'Endodoncia', 50.00, 60.00, 0.65, 280.00),
    ('ENDO_MULTI', 'Endodoncia Multirradicular', 'Endodoncia', 80.00, 80.00, 0.65, 380.00),
    ('EXO_SIMPLE', 'Exodoncia Simple', 'Cirugía', 25.00, 35.00, 0.55, 120.00),
    ('EXO_TERCERA', 'Exodoncia de Tercera Molar', 'Cirugía', 70.00, 60.00, 0.70, 350.00),
    ('CORONA_ZIRC', 'Corona de Zirconio', 'Rehabilitación', 180.00, 70.00, 0.60, 600.00)
ON CONFLICT (codigo) DO NOTHING;
