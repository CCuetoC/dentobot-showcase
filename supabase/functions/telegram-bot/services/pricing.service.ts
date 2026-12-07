import {
  ExtraccionClinicaDTO,
  CotizacionCalculadaDTO,
  ItemCotizacionCalculada,
} from '../types/clinical.types.ts';
import { AliasServicioRow, CatalogoServicioRow } from '../types/database.types.ts';
import { CurrencyCode, redondearDinero } from '../utils/currency.ts';
import { normalizarTexto } from '../utils/normalize-text.ts';

export class PricingService {
  /**
   * Calcula determinísticamente los costos y precios basados en el catálogo
   */
  static calcularCotizacion(
    extraccion: ExtraccionClinicaDTO,
    catalogo: CatalogoServicioRow[],
    moneda: CurrencyCode = 'PEN',
    aliases: AliasServicioRow[] = [],
  ): CotizacionCalculadaDTO {
    const itemsCalculados: ItemCotizacionCalculada[] = extraccion.items.map((item) => {
      const match = this.encontrarServicioEnCatalogo(item.servicio_detectado, catalogo, aliases);

      if (!match) {
        throw new Error(
          `SERVICIO_NO_ENCONTRADO: No se encontró en el catálogo el servicio "${item.servicio_detectado}".`
        );
      }

      const costoInsumos = Number(match.costo_insumos_base);
      const costoSillon = Number(match.costo_fijo_sillon);
      const margen = Number(match.margen_ganancia_sugerido);
      
      // Determinismo: Si el catálogo tiene precio base explícito, se utiliza; 
      // de lo contrario se calcula: (Insumos + Sillón) * (1 + Margen)
      const precioUnitario = Number(match.precio_venta_base) > 0
        ? Number(match.precio_venta_base)
        : redondearDinero((costoInsumos + costoSillon) * (1 + margen));

      const cantidad = Math.max(1, item.cantidad || 1);
      const subtotalBruto = redondearDinero(precioUnitario * cantidad);

      return {
        servicio_id: match.id,
        nombre_servicio: match.nombre_servicio,
        pieza_dental: item.pieza_dental || null,
        cantidad,
        costo_insumos_unitario: costoInsumos,
        costo_sillon_unitario: costoSillon,
        margen_aplicado: margen,
        precio_unitario_base: precioUnitario,
        subtotal_bruto: subtotalBruto,
      };
    });

    const subtotalBrutoTotal = redondearDinero(
      itemsCalculados.reduce((acc, curr) => acc + curr.subtotal_bruto, 0)
    );

    const descPorcentaje = Math.min(100, Math.max(0, extraccion.descuento_porcentaje || 0));
    const montoDescuento = redondearDinero((subtotalBrutoTotal * descPorcentaje) / 100);

    const totalNeto = redondearDinero(Math.max(0, subtotalBrutoTotal - montoDescuento));

    return {
      paciente: extraccion.paciente || 'Paciente General',
      items: itemsCalculados,
      subtotal_bruto: subtotalBrutoTotal,
      descuento_porcentaje: descPorcentaje,
      monto_descuento: montoDescuento,
      total_neto: totalNeto,
      moneda,
    };
  }

  /**
   * Busca el nombre canónico, código o alias explícito del catálogo del tenant.
   * Las abreviaciones solo se aceptan cuando están registradas explícitamente
   * para el tenant; nunca se elige por subconjuntos de palabras.
   */
  private static encontrarServicioEnCatalogo(
    textoServicio: string,
    catalogo: CatalogoServicioRow[],
    aliases: AliasServicioRow[],
  ): CatalogoServicioRow | null {
    if (!textoServicio) return null;
    const query = normalizarTexto(textoServicio);
    const coincidenciasExactas = catalogo.filter((servicio) =>
      normalizarTexto(servicio.nombre_servicio) === query
      || normalizarTexto(servicio.codigo) === query
    );
    if (coincidenciasExactas.length === 1) return coincidenciasExactas[0];
    if (coincidenciasExactas.length > 1) return null;

    const serviciosPorId = new Map(catalogo.map((servicio) => [servicio.id, servicio]));
    const coincidenciasAlias = aliases
      .filter((alias) => alias.activo && normalizarTexto(alias.alias_normalizado) === query)
      .map((alias) => serviciosPorId.get(alias.servicio_id))
      .filter((servicio): servicio is CatalogoServicioRow => Boolean(servicio));
    const idsAlias = new Set(coincidenciasAlias.map((servicio) => servicio.id));
    if (idsAlias.size === 1) return coincidenciasAlias[0];
    if (idsAlias.size > 1) return null;

    return null;
  }
}
