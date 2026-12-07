export interface CustomCatalogInput {
  name: string;
  category: string;
  price: number;
  description: string;
}

export function catalogServiceTenantPath(serviceId: string, dentistId: string): string {
  return `catalogo_servicios?id=eq.${encodeURIComponent(serviceId)}&dentista_id=eq.${encodeURIComponent(dentistId)}`;
}

export function validarServicioPersonalizado(input: CustomCatalogInput): string | null {
  if (!input.name || input.name.length > 160) return 'El nombre debe tener entre 1 y 160 caracteres.';
  if (!input.category || input.category.length > 80) return 'Selecciona una categoría válida.';
  if (input.description.length > 240) return 'La descripción no puede superar 240 caracteres.';
  if (!Number.isFinite(input.price) || input.price < 0.01 || input.price > 100000) return 'El precio debe estar entre 0.01 y 100,000.';
  return null;
}
