/** Construye el enlace de la Mini App sin exponer el token en la query. */
export function construirPanelUrl(miniAppUrl: string, version: string, panelToken: string): string {
  const url = new URL(miniAppUrl);
  url.searchParams.set('v', version);
  url.hash = new URLSearchParams({ panel_token: panelToken }).toString();
  return url.toString();
}
