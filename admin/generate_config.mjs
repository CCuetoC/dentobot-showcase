import { mkdir, writeFile } from 'node:fs/promises';

const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const metricsUrl = process.env.ADMIN_METRICS_URL || process.env.NEXT_PUBLIC_ADMIN_METRICS_URL;

const missing = [
  ['SUPABASE_URL', supabaseUrl],
  ['SUPABASE_PUBLISHABLE_KEY', supabasePublishableKey],
  ['ADMIN_METRICS_URL', metricsUrl],
].filter(([, value]) => !value);

if (missing.length > 0) {
  throw new Error(`Faltan variables públicas del dashboard: ${missing.map(([name]) => name).join(', ')}`);
}

await mkdir('public', { recursive: true });
const config = {
  supabaseUrl: supabaseUrl.replace(/\/$/, ''),
  supabasePublishableKey,
  metricsUrl: metricsUrl.replace(/\/$/, ''),
};
const contents = `window.DENTOBOT_ADMIN_CONFIG = ${JSON.stringify(config)};\n`;
await writeFile('public/config.js', contents, 'utf8');
