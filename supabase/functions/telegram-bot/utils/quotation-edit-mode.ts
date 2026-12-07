export function debeEditarCotizacion(params: {
  estado: string | null | undefined;
  tieneCotizacionRespondida: boolean;
}): boolean {
  return params.tieneCotizacionRespondida || params.estado === 'corrigiendo';
}
