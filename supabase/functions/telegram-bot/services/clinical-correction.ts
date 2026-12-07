import { ExtraccionClinicaDTO } from '../types/clinical.types.ts';

/**
 * Conserva el estado clínico anterior cuando el modelo omite un campo
 * durante una corrección parcial. La IA propone el cambio; esta fusión es
 * determinista y evita perder datos no relacionados con la instrucción.
 */
export function fusionarCorreccionClinica(
  anterior: ExtraccionClinicaDTO,
  correccion: Partial<ExtraccionClinicaDTO>,
): ExtraccionClinicaDTO {
  const itemsFuente = Array.isArray(correccion.items) && correccion.items.length > 0
    ? correccion.items
    : anterior.items;
  const items = itemsFuente.map((item) => ({
    servicio_detectado: item.servicio_detectado,
    pieza_dental: item.pieza_dental ?? null,
    cantidad: item.cantidad,
  }));

  return {
    paciente: correccion.paciente?.trim() ? correccion.paciente : anterior.paciente,
    items,
    descuento_porcentaje: typeof correccion.descuento_porcentaje === 'number'
      ? correccion.descuento_porcentaje
      : anterior.descuento_porcentaje,
    confianza_extraccion: typeof correccion.confianza_extraccion === 'number'
      ? correccion.confianza_extraccion
      : anterior.confianza_extraccion,
  };
}
