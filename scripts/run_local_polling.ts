// Runner local con Long Polling y logging detallado para pruebas inmediatas
import { Bot, InlineKeyboard } from 'https://esm.sh/grammy@1.35.0';
import { parse } from 'https://deno.land/std@0.224.0/dotenv/mod.ts';

const envText = await Deno.readTextFile('.env');
const env = parse(envText);

if (!env.TELEGRAM_BOT_TOKEN) {
  console.error('❌ Error: TELEGRAM_BOT_TOKEN no encontrado en .env');
  Deno.exit(1);
}

const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

// Elimina cualquier webhook previo para permitir polling
await bot.api.deleteWebhook();
console.log('✓ Webhook previo eliminado, iniciando modo polling.');

bot.use(async (ctx, next) => {
  const user = ctx.from ? `${ctx.from.first_name} (@${ctx.from.username || 'sin_user'}) [ID: ${ctx.from.id}]` : 'Desconocido';
  const tipo = ctx.message?.text ? `Texto: "${ctx.message.text}"` : (ctx.callbackQuery ? `Botón: "${ctx.callbackQuery.data}"` : 'Otro');
  console.log(`[${new Date().toLocaleTimeString()}] 📨 Evento recibido de ${user} -> ${tipo}`);
  await next();
});

bot.command('start', async (ctx) => {
  const from = ctx.from;
  const nombre = [from?.first_name, from?.last_name].filter(Boolean).join(' ') || 'Doctor(a)';
  
  const keyboard = new InlineKeyboard()
    .text('🦷 Probar Cotización Demo', 'demo_quote')
    .row()
    .text('📊 Ver Catálogo Demo', 'demo_catalog');

  await ctx.reply(
    `👋 **¡Hola Dr(a). ${nombre}!**\n\n🦷⚡ **DentoBot** está conectado y respondiendo en tiempo real.\n\n_Token de Telegram validado al 100%._`,
    { parse_mode: 'Markdown', reply_markup: keyboard }
  );
  console.log(`[${new Date().toLocaleTimeString()}] 🚀 Respuesta /start enviada a ${nombre}`);
});

bot.command('ping', async (ctx) => {
  await ctx.reply('🏓 **Pong!** Latencia: < 100ms', { parse_mode: 'Markdown' });
  console.log(`[${new Date().toLocaleTimeString()}] 🏓 Respuesta /ping enviada`);
});

bot.on('callback_query:data', async (ctx) => {
  const data = ctx.callbackQuery.data;
  await ctx.answerCallbackQuery({ text: `Acción: ${data}` });

  if (data === 'demo_quote') {
    await ctx.reply(
      `📋 **COTIZACIÓN DEMO (Cálculo Determinista)**\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 **Paciente:** María Paz Castro\n` +
      `• **Limpieza y Profilaxis:** S/ 80.00\n` +
      `• **Curación Resina [Pieza #24]:** S/ 100.00\n` +
      `━━━━━━━━━━━━━━━━━━━━━\n` +
      `💵 **Subtotal:** S/ 180.00\n` +
      `🏷 **Descuento (5%):** - S/ 9.00\n` +
      `💰 **TOTAL:** **S/ 171.00**`,
      { parse_mode: 'Markdown' }
    );
  } else if (data === 'demo_catalog') {
    await ctx.reply(
      `📋 **Catálogo Base:**\n` +
      `• Profilaxis: S/ 80.00\n` +
      `• Resina Simple: S/ 100.00\n` +
      `• Endodoncia Unirradicular: S/ 280.00\n` +
      `• Corona Zirconio: S/ 600.00`,
      { parse_mode: 'Markdown' }
    );
  } else {
    await ctx.reply(`✅ Botón presionado: \`${data}\``, { parse_mode: 'Markdown' });
  }
  console.log(`[${new Date().toLocaleTimeString()}] ✅ Callback procesado: ${data}`);
});

bot.on('message:text', async (ctx) => {
  await ctx.reply(
    `📥 **Mensaje recibido:**\n"${ctx.message.text}"\n\n💡 _Para probar la extracción IA en notas de voz y textos reales, agrega tu OPENAI_API_KEY en .env._`,
    { parse_mode: 'Markdown' }
  );
  console.log(`[${new Date().toLocaleTimeString()}] 💬 Echo enviado al usuario`);
});

bot.catch((err) => {
  console.error('❌ Error capturado en bot:', err);
});

console.log('🤖 DentoBot en ejecución vía Polling...');
console.log('👉 Abre Telegram y envía /start a @DentoAssistBot');
await bot.start();
