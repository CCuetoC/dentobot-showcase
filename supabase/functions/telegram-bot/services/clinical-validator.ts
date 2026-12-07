import { ExtraccionClinicaDTO, ItemTratamientoDTO } from '../types/clinical.types.ts';

type ClinicalAiProvider = 'openai' | 'gemini';

export class ClinicalExtractionSchemaError extends Error {
  constructor(public readonly field: string, message: string, provider: ClinicalAiProvider = 'openai') {
    super(`${provider.toUpperCase()}_EXTRACTION_INVALID_SCHEMA: ${field} ${message}`);
    this.name = 'ClinicalExtractionSchemaError';
  }
}

function optionalText(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new ClinicalExtractionSchemaError(field, 'debe ser texto o null');
  return value.trim() || null;
}

export function validarExtraccionClinica(
  raw: unknown,
  provider: ClinicalAiProvider = 'openai',
): ExtraccionClinicaDTO {
  const schemaError = (field: string, message: string) =>
    new ClinicalExtractionSchemaError(field, message, provider);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw schemaError('root', 'debe ser un objeto');
  }
  const value = raw as Record<string, unknown>;
  if (!Array.isArray(value.items) || value.items.length === 0) {
    throw schemaError('items', 'debe contener al menos un tratamiento');
  }
  if (value.items.length > 10) {
    throw schemaError('items', 'no puede contener más de 10 tratamientos');
  }

  const items: ItemTratamientoDTO[] = value.items.map((rawItem, index) => {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      throw schemaError(`items[${index}]`, 'debe ser un objeto');
    }
    const item = rawItem as Record<string, unknown>;
    const servicio = optionalText(item.servicio_detectado, `items[${index}].servicio_detectado`);
    if (!servicio) throw schemaError(`items[${index}].servicio_detectado`, 'es obligatorio');
    if (typeof item.cantidad !== 'number' || !Number.isInteger(item.cantidad) || item.cantidad < 1) {
      throw schemaError(`items[${index}].cantidad`, 'debe ser un entero mayor o igual a 1');
    }
    const pieza = optionalText(item.pieza_dental, `items[${index}].pieza_dental`);
    if (pieza !== null && !/^\d{2}$/.test(pieza)) {
      throw schemaError(`items[${index}].pieza_dental`, 'debe usar dos dígitos FDI o null');
    }
    return {
      servicio_detectado: servicio,
      pieza_dental: pieza,
      cantidad: item.cantidad,
    };
  });

  const descuento = value.descuento_porcentaje ?? 0;
  if (typeof descuento !== 'number' || !Number.isFinite(descuento) || descuento < 0 || descuento > 100) {
    throw schemaError('descuento_porcentaje', 'debe ser un número entre 0 y 100');
  }
  const confianza = value.confianza_extraccion ?? 0;
  if (typeof confianza !== 'number' || !Number.isFinite(confianza) || confianza < 0 || confianza > 1) {
    throw schemaError('confianza_extraccion', 'debe ser un número entre 0 y 1');
  }

  return {
    paciente: optionalText(value.paciente, 'paciente'),
    items,
    descuento_porcentaje: descuento,
    confianza_extraccion: confianza,
  };
}
