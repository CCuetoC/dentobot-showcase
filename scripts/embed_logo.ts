import { encodeBase64 } from 'https://deno.land/std@0.224.0/encoding/base64.ts';

async function embedLogo() {
  // Keep the original source asset for documentation/branding, but embed the
  // optimized 512px RGB version in Edge Functions to avoid inflating bundles.
  const bytes = await Deno.readFile('DentoBotLogoOptimized.png');
  const b64 = encodeBase64(bytes);

  const fileContent = `// Logo DentoBot embebido en Base64 para Serverless Edge Functions
export const DENTOBOT_LOGO_BASE64 = "${b64}";
`;

  await Deno.mkdir('supabase/functions/telegram-bot/assets', { recursive: true });
  await Deno.writeTextFile('supabase/functions/telegram-bot/assets/logo.ts', fileContent);
  console.log(`Logo embebido en Base64: ${bytes.length} bytes -> assets/logo.ts generado.`);
}

embedLogo();
