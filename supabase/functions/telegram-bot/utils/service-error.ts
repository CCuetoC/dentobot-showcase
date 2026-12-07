export function mensajeServicioNoEncontrado(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error);
  if (!message.startsWith('SERVICIO_NO_ENCONTRADO:')) return null;

  const nombre = message.match(/servicio "([^"]*)"/u)?.[1]?.trim().slice(0, 120)
    || 'ese procedimiento';
  return `⚠️ No encontré el procedimiento "${nombre}" en tu lista de precios. Revisa el nombre o agrégalo al catálogo.`;
}
