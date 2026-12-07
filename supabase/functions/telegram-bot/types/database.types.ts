/**
 * Tipos de base de datos Supabase PostgreSQL
 */

export interface DentistaRow {
  id: string;
  id_telegram: number;
  nombre: string;
  clinica: string;
  telefono?: string | null;
  email?: string | null;
  telefono_display?: string | null;
  direccion?: string | null;
  ciudad?: string | null;
  distrito?: string | null;
  pais?: string | null;
  logo_storage_path?: string | null;
  paleta_color?: 'verde-esmeralda' | 'azul-profesional' | 'azul-marino' | 'terracota';
  moneda?: 'PEN' | 'USD' | 'EUR';
  /** @deprecated Usar el estado derivado de public.suscripciones. No usar para autorizar acceso. */
  plan?: 'free' | 'pro';
  rol_acceso?: 'admin' | 'dentist';
  /** @deprecated Legacy. La fuente comercial es public.suscripciones.estado. */
  suscripcion_estado?: 'activo' | 'cancelado' | 'expirado';
  /** @deprecated Legacy. La vigencia se deriva de public.suscripciones. */
  suscripcion_expiracion?: string | null;
  onboarding_completo?: boolean;
  fecha_registro: string;
}

export interface SubscriptionAccess {
  permitido: boolean;
  motivo: 'prueba_activa' | 'suscripcion_activa' | 'pago_pendiente' | 'prueba_agotada' | 'sin_suscripcion' | 'cuenta_exenta' | 'error_acceso';
  estado: 'trial' | 'activa' | 'impaga' | 'exenta' | null;
  cotizaciones_emitidas: number;
  limite_prueba: number;
  fecha_fin: string | null;
}

export interface CatalogoServicioRow {
  id: string;
  dentista_id?: string | null;
  codigo: string;
  nombre_servicio: string;
  categoria: string;
  costo_insumos_base: number;
  costo_fijo_sillon: number;
  margen_ganancia_sugerido: number;
  precio_venta_base: number;
  codigo_cdt?: string | null;
  descripcion_comercial?: string | null;
  costo_laboratorio?: number;
  permite_descuento?: boolean;
  origen_catalogo?: 'oficial' | 'demo' | 'legacy' | 'custom';
  activo: boolean;
  created_at: string;
}

export interface AliasServicioRow {
  id: string;
  dentista_id: string;
  servicio_id: string;
  alias: string;
  alias_normalizado: string;
  activo: boolean;
  created_at: string;
}

export type EstadoCotizacion = 'pendiente' | 'confirmado' | 'corrigiendo' | 'cancelado';

export function etiquetaEstadoCotizacion(estado: EstadoCotizacion): string {
  const etiquetas: Record<EstadoCotizacion, string> = {
    pendiente: 'Pendiente de emisión',
    confirmado: 'Emitida',
    corrigiendo: 'En edición',
    cancelado: 'Descartada',
  };
  return etiquetas[estado];
}

export interface CotizacionTrackerRow {
  id: string;
  telegram_message_id: number;
  dentista_id: string;
  datos_json: Record<string, unknown>;
  calculo_costos?: Record<string, unknown> | null;
  estado: EstadoCotizacion;
  pdf_url?: string | null;
  fecha_creacion: string;
  fecha_actualizacion: string;
  correlation_id?: string | null;
  emision_en_proceso?: boolean;
  emision_iniciada_at?: string | null;
  emision_intento_id?: string | null;
  emision_estado?: EstadoEmisionCotizacion;
  pdf_telegram_message_id?: number | null;
}

export type EstadoEmisionCotizacion =
  | 'pendiente'
  | 'emitiendo'
  | 'entregado'
  | 'entrega_incierta'
  | 'confirmado';

export interface ReporteMensualRow {
  estado: EstadoCotizacion;
  calculo_costos?: {
    total_neto?: number;
    monto_descuento?: number;
    items?: unknown[];
  } | null;
  fecha_creacion: string;
}
