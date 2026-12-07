export function debeActualizarSuscripcion(
  estadoActual: string | null | undefined,
): boolean {
  return estadoActual !== 'exenta';
}
