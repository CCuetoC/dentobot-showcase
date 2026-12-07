/**
 * DTOs de extracción de Inteligencia Artificial (GPT-5.6 Luna)
 */

export interface ItemTratamientoDTO {
  servicio_detectado: string;
  pieza_dental?: string | null;
  cantidad: number;
}

export interface ExtraccionClinicaDTO {
  paciente: string | null;
  items: ItemTratamientoDTO[];
  descuento_porcentaje: number;
  confianza_extraccion: number;
}

export interface UsoModeloIA {
  provider?: 'openai' | 'gemini';
  request_id?: string | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  total_tokens?: number | null;
}

export interface ResultadoExtraccionIA {
  extraccion: ExtraccionClinicaDTO;
  uso: UsoModeloIA;
}

export interface ResultadoTranscripcionIA {
  texto: string;
  uso: UsoModeloIA;
}

export interface ItemCotizacionCalculada {
  servicio_id?: string;
  nombre_servicio: string;
  pieza_dental?: string | null;
  cantidad: number;
  costo_insumos_unitario: number;
  costo_sillon_unitario: number;
  margen_aplicado: number;
  precio_unitario_base: number;
  subtotal_bruto: number;
}

export interface CotizacionCalculadaDTO {
  paciente: string;
  items: ItemCotizacionCalculada[];
  subtotal_bruto: number;
  descuento_porcentaje: number;
  monto_descuento: number;
  total_neto: number;
  moneda: string;
}
