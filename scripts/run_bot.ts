// Runner integral de DentoBot conectado a Supabase y Generador de PDF
import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';

// Cargar variables de entorno en Deno.env antes de importar módulos
const envText = await Deno.readTextFile('.env');
const env = parse(envText);
for (const [k, v] of Object.entries(env)) {
  Deno.env.set(k, v);
}

import { bot } from '../supabase/functions/telegram-bot/bot.ts';

console.log('=== INICIANDO DENTOBOT INTEGRAL CON SUPABASE & PDF ===');
await bot.api.deleteWebhook();
console.log('✓ Webhook limpiado.');

console.log('🤖 DentoBot conectado a Supabase y listo para recibir órdenes.');
console.log('👉 Envía /start o /catalogo a @DentoAssistBot');

await bot.start();
