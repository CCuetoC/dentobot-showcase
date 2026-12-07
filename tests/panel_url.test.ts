import { construirPanelUrl } from '../supabase/functions/_shared/panel-url.ts';

Deno.test('coloca el token de la Mini App en el fragmento y no en la query', () => {
  const result = new URL(construirPanelUrl(
    'https://miniapp.example.com/panel?existing=1',
    '20260823-1',
    '123.456.signature',
  ));

  if (result.searchParams.has('panel_token')) throw new Error('El token no debe viajar en la query');
  if (result.hash !== '#panel_token=123.456.signature') throw new Error('El token debe viajar en el fragmento');
  if (result.searchParams.get('v') !== '20260823-1') throw new Error('Debe conservarse la versión del panel');
});
