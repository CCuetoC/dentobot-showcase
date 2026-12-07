import { Bot, InlineKeyboard, InputFile, Keyboard } from 'grammy';
import { config } from './config.ts';
import { inicioYFinMesEnLima } from '../_shared/time.ts';
import { construirPanelUrl } from '../_shared/panel-url.ts';
import { mensajeResultadoReclamo } from '../_shared/emission-claim.ts';
import { supabaseService } from './services/supabase.service.ts';
import { OpenAIService } from './services/openai.service.ts';
import { PricingService } from './services/pricing.service.ts';
import { PDFService } from './services/pdf.service.ts';
import { fusionarCorreccionClinica } from './services/clinical-correction.ts';
import {
  CotizacionCalculadaDTO,
  ExtraccionClinicaDTO,
  ResultadoExtraccionIA,
} from './types/clinical.types.ts';
import { formatMoney, currencySymbol } from './utils/currency.ts';
import { debeEditarCotizacion } from './utils/quotation-edit-mode.ts';
import { fetchConTimeout } from './utils/fetch-timeout.ts';
import { mensajeServicioNoEncontrado } from './utils/service-error.ts';
import { mensajeErrorExtraccion, obtenerCandidatosCompatibles } from './utils/clinical-error.ts';
import {
  construirCaptionCotizacionPlano,
  construirResumenCotizacionPlano,
} from './utils/telegram-messages.ts';
import { debeMarcarEntregaIncierta } from './utils/telegram-delivery.ts';
import {
  AudioSizeLimitError,
  MAX_AUDIO_BYTES,
  readResponseBytesWithLimit,
} from './utils/audio-limits.ts';
import { normalizeGeminiAudioMimeType } from './services/gemini-generate-content.ts';

function contarPalabras(texto: string): number {
  const limpio = texto.trim();
  return limpio ? limpio.split(/\s+/u).length : 0;
}

function serializarError(error: unknown): string {
  if (error instanceof Error) return error.stack || error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function correlationIdParaUpdate(updateId: unknown): string {
  if (Number.isSafeInteger(updateId) && Number(updateId) >= 0) {
    const hexadecimal = BigInt(Number(updateId)).toString(16).padStart(12, '0');
    return `00000000-0000-4000-8000-${hexadecimal.slice(-12)}`;
  }
  return crypto.randomUUID();
}

function registrarReintentoYaProcesado(updateId: unknown, trackerId: string): void {
  console.log(JSON.stringify({
    level: 'info',
    event: 'telegram_update_side_effect_already_completed',
    update_id: updateId,
    tracker_id: trackerId,
  }));
}

async function responderConOpcionesClinicas(
  ctx: any,
  messageId: number,
  error: unknown,
  texto: string,
  catalogoNombres: string[],
  dentistaId: string,
): Promise<boolean> {
  const errorMessage = error instanceof Error ? error.message : String(error);
  if (!/^(OPENAI|GEMINI)_EXTRACTION_INVALID_SCHEMA: items/u.test(errorMessage)) return false;

  const candidatos = obtenerCandidatosCompatibles(texto, catalogoNombres);
  if (candidatos.length < 2 || candidatos.length > 6) return false;

  const requestId = await supabaseService.createAmbiguousClinicalRequest(
    dentistaId,
    ctx.chat.id,
    ctx.message?.message_id || 0,
    texto,
    candidatos,
  );
  const keyboard = new InlineKeyboard();
  const indicadores = ['🔵', '🟢', '🟣', '🟠'];
  candidatos.forEach((nombre, index) => {
    const nombreVisible = nombre.length > 42 ? `${nombre.slice(0, 41).trimEnd()}…` : nombre;
    keyboard.text(
      `${indicadores[index]}  ${nombreVisible}`,
      `ambiguous:${requestId}:${index}`,
    ).row();
  });

  await ctx.api.editMessageText(
    ctx.chat.id,
    messageId,
    '⚠️ Encontré varias opciones compatibles.\n\nToca una opción para continuar:',
    { reply_markup: keyboard },
  );
  return true;
}

export const bot = new Bot(config.telegramBotToken);

// El callback del webhook necesita recibir los errores para que index.ts pueda
// marcar el update como fallido y devolver 5xx. No convertirlos en 200 aquí.
bot.catch((error) => {
  console.error(JSON.stringify({
    level: 'error',
    event: 'telegram_bot_error',
    error: serializarError(error.error),
  }));
  throw error.error;
});

async function crearTokenPanel(idTelegram: number): Promise<string> {
  const expira = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
  const contenido = `${idTelegram}.${expira}`;
  const clave = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`DentoBotPanel:${config.telegramBotToken}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const firma = new Uint8Array(await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(contenido)));
  const firmaHex = [...firma].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${contenido}.${firmaHex}`;
}

async function obtenerPanelUrl(idTelegram: number): Promise<string> {
  // El fragmento no se envía en las peticiones HTTP ni en la cabecera Referer.
  // La Mini App lo usa solo como compatibilidad para clientes sin initData.
  return construirPanelUrl(config.miniAppUrl, '20260823-1', await crearTokenPanel(idTelegram));
}

/** Genera y envía una cotización solicitada desde la Mini App. */
export async function enviarCotizacionPDFDesdePanel(input: {
  cotizacionId: string;
  dentistaId?: string;
  telegramChatId: number;
}): Promise<void> {
  const dentista = await supabaseService.getOrCreateDentista(input.telegramChatId, 'Odontólogo');
  if (input.dentistaId && dentista.id !== input.dentistaId) throw new Error('TENANT_SCOPE_MISMATCH');
  const cotizacionRow = await supabaseService.getCotizacionById({
    cotizacionId: input.cotizacionId,
    dentistaId: dentista.id,
    telegramChatId: input.telegramChatId,
  });
  if (!cotizacionRow?.calculo_costos) throw new Error('COTIZACION_NO_ENCONTRADA');

  const scope = {
    cotizacionId: input.cotizacionId,
    dentistaId: dentista.id,
    telegramChatId: input.telegramChatId,
  };
  const intentoId = crypto.randomUUID();
  const resultadoReclamo = await supabaseService.reclamarCotizacionEmision(scope, intentoId);
  if (resultadoReclamo.resultado !== 'reclamada') {
    throw new Error(`PDF_EMISION_NO_RECLAMADA: ${resultadoReclamo.resultado}`);
  }

  const calculo = cotizacionRow.calculo_costos as unknown as CotizacionCalculadaDTO;
  const paciente = String(calculo.paciente || 'Paciente general').trim() || 'Paciente general';
  let entregaIntentada = false;
  let entregaRegistrada = false;
  let pdfTelegramMessageId: number | null = null;
  try {
    const pdfBuffer = await PDFService.generarCotizacionPDF(calculo, dentista);
    const nombreArchivo = `Presupuesto_${paciente.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, '_')}.pdf`;
    entregaIntentada = true;
    const sentMessage = await bot.api.sendDocument(input.telegramChatId, new InputFile(pdfBuffer, nombreArchivo), {
      caption: construirCaptionCotizacionPlano(calculo),
    });
    const telegramMessageId = sentMessage.message_id;
    if (!Number.isSafeInteger(telegramMessageId) || telegramMessageId <= 0) {
      throw new Error('PDF_ENTREGA_SIN_MESSAGE_ID');
    }
    pdfTelegramMessageId = telegramMessageId;
    entregaRegistrada = await supabaseService.registrarEntregaCotizacion(
      scope,
      intentoId,
      pdfTelegramMessageId,
    );
    if (!entregaRegistrada) throw new Error('PDF_ENTREGA_NO_REGISTRADA');
    const confirmado = await supabaseService.confirmarEntregaCotizacion(
      scope,
      intentoId,
      pdfTelegramMessageId,
    );
    if (!confirmado) throw new Error('PDF_ENTREGA_NO_CONFIRMADA');
  } catch (error) {
    if (!entregaIntentada) {
      await supabaseService.liberarCotizacionEmision(scope, intentoId);
    } else if (entregaRegistrada) {
      // El estado entregado ya está persistido. Si falla la confirmación, no
      // se libera ni se reemite: la confirmación manual sigue siendo segura.
    } else if (debeMarcarEntregaIncierta(error, pdfTelegramMessageId)) {
      await supabaseService.marcarEntregaCotizacionIncierta(scope, intentoId, pdfTelegramMessageId);
    } else {
      // Telegram devolvió un rechazo definitivo antes de aceptar el archivo.
      await supabaseService.liberarCotizacionEmision(scope, intentoId);
    }
    throw error;
  }
}

// ==========================================
// COMANDO: /start
// ==========================================
async function responderInicio(ctx: any): Promise<void> {
  const from = ctx.from;
  if (!from) return;

  const nombre = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Doctor(a)';
  await supabaseService.getOrCreateDentista(from.id, nombre);

  const mensajeBienvenida = `¡Hola, Dr. ${nombre}! Bienvenido a Dr. DentoBot. 🦷⚡

Después de tu consulta, envíame un texto o audio con los tratamientos que ya indicaste. Por ejemplo:
«Paciente Ana: profilaxis y resina en pieza 24».

Te mostraré un resumen para confirmar y luego generaré el PDF. DentoBot no diagnostica ni decide tratamientos.

Cuando quieras personalizar precios, logo o datos de tu consultorio, pulsa «🦷 Abrir mi panel».`;

  try {
    const panelUrl = await obtenerPanelUrl(from.id);
    const replyKeyboard = new Keyboard()
      .text('🔄 Reiniciar DentoBot')
      .webApp('🦷 Abrir mi panel', panelUrl)
      .resized();
    await ctx.api.setChatMenuButton({
      chat_id: ctx.chat.id,
      menu_button: { type: 'default' },
    });
    await ctx.reply(mensajeBienvenida, { reply_markup: replyKeyboard });
  } catch (error) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'telegram_start_reply_failed',
      error: serializarError(error),
    }));
    throw error;
  }
}

bot.command('start', responderInicio);
// Conserva compatibilidad con teclados históricos que todavía muestran
// "🦷 Iniciar DentoBot"; los nuevos teclados usan "🔄 Reiniciar DentoBot".
bot.hears(/^(?:🦷\s*Iniciar DentoBot|🔄\s*Reiniciar DentoBot)$/u, responderInicio);

async function responderCatalogo(ctx: any): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const nombreDentista = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Doctor';
  const dentista = await supabaseService.getOrCreateDentista(from.id, nombreDentista);
  const catalogo = await supabaseService.getCatalogoServicios(dentista.id);
  if (!catalogo || catalogo.length === 0) {
    return ctx.reply('No hay procedimientos activos en tu lista de precios actualmente.');
  }

  const simbolo = currencySymbol(dentista.moneda);
  let texto = `📋 LISTA DE PRECIOS Y SERVICIOS (${simbolo})\n\n`;
  catalogo.forEach((item) => {
    const detallePrecio = item.origen_catalogo === 'oficial'
      ? `Precio oficial: ${formatMoney(item.precio_venta_base, dentista.moneda)}`
      : `Precio Base: ${formatMoney(item.precio_venta_base, dentista.moneda)} | Insumos: ${formatMoney(item.costo_insumos_base, dentista.moneda)}`;
    texto += `• ${item.nombre_servicio}\n  ${detallePrecio}\n`;
  });

  // Telegram limita cada mensaje a 4096 caracteres. El catálogo oficial contiene
  // 116 procedimientos, por lo que se envía en bloques seguros.
  const bloques: string[] = [];
  let bloqueActual = '';
  for (const linea of texto.split('\n')) {
    const candidato = bloqueActual ? `${bloqueActual}\n${linea}` : linea;
    if (candidato.length > 3500 && bloqueActual) {
      bloques.push(bloqueActual);
      bloqueActual = linea;
    } else {
      bloqueActual = candidato;
    }
  }
  if (bloqueActual) bloques.push(bloqueActual);

  for (const bloque of bloques) {
    await ctx.reply(bloque);
  }
}

// ==========================================
// COMANDO: /catalogo
// ==========================================
bot.command('catalogo', responderCatalogo);

async function cambiarEstadoServicio(ctx: any, activo: boolean): Promise<void> {
  const from = ctx.from;
  if (!from) return;
  const nombreDentista = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Doctor';
  const dentista = await supabaseService.getOrCreateDentista(from.id, nombreDentista);
  const comando = activo ? 'activar' : 'desactivar';
  const identificador = (ctx.message?.text || '').replace(new RegExp(`^\\/${comando}(?:@\\w+)?\\s*`, 'i'), '').trim();

  if (!identificador) {
    return ctx.reply(`Formato: /${comando} <nombre exacto del servicio>`);
  }

  try {
    const servicio = await supabaseService.actualizarEstadoServicio(dentista.id, identificador.replace(/^"|"$/g, ''), activo);
    await ctx.reply(`${activo ? '✅ Activado' : '✅ Desactivado'} en tu lista de precios: ${servicio.nombre_servicio}`);
  } catch (error) {
    const mensaje = (error as Error).message;
    if (mensaje.startsWith('SERVICIO_AMBIGUO')) {
      return ctx.reply('Encontré varios servicios. Usa el nombre exacto entre comillas.');
    }
    if (mensaje.startsWith('SERVICIO_NO_ENCONTRADO')) {
      return ctx.reply('No encontré ese servicio en tu lista de precios. Usa /catalogo para revisar el nombre.');
    }
    console.error('[Bot] Error actualizando estado del catálogo:', error);
    await ctx.reply('No se pudo actualizar el estado del servicio.');
  }
}

bot.command('activar', (ctx) => cambiarEstadoServicio(ctx, true));
bot.command('desactivar', (ctx) => cambiarEstadoServicio(ctx, false));

// ==========================================
// COMANDO: /perfil
// ==========================================
bot.command('perfil', async (ctx) => {
  const from = ctx.from;
  if (!from) return;

  const nombreDentista = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Doctor';
  let dentista = await supabaseService.getOrCreateDentista(from.id, nombreDentista);
  const argumentos = (ctx.message?.text || '').replace(/^\/perfil(?:@\w+)?\s*/i, '').trim();

  if (argumentos) {
    const updates: {
      clinica?: string;
      telefono_display?: string;
      direccion?: string;
      ciudad?: string;
      distrito?: string;
      moneda?: 'PEN' | 'USD' | 'EUR';
    } = {};

    for (const parte of argumentos.split('|')) {
      const separador = parte.indexOf('=');
      if (separador <= 0) continue;
      const clave = parte.slice(0, separador).trim().toLowerCase();
      const valor = parte.slice(separador + 1).trim();
      if (!valor) continue;

      if (clave === 'clinica' || clave === 'clínica') updates.clinica = valor;
      if (clave === 'telefono' || clave === 'teléfono') updates.telefono_display = valor;
      if (clave === 'direccion' || clave === 'dirección') updates.direccion = valor;
      if (clave === 'ciudad') updates.ciudad = valor;
      if (clave === 'distrito') updates.distrito = valor;
      if (clave === 'moneda' && ['PEN', 'USD', 'EUR'].includes(valor.toUpperCase())) {
        updates.moneda = valor.toUpperCase() as 'PEN' | 'USD' | 'EUR';
      }
    }

    if (Object.keys(updates).length === 0) {
      return ctx.reply('Formato no reconocido. Ejemplo:\n/perfil clínica=Consultorio Dental | teléfono=999888777 | dirección=Av. Larco 123 | ciudad=Lima | distrito=Miraflores');
    }

    dentista = await supabaseService.actualizarPerfilDentista(dentista.id, updates);
    await ctx.reply('✅ Perfil de clínica actualizado. Los próximos PDF mostrarán estos datos.');
    return;
  }

  const telefono = dentista.telefono_display || dentista.telefono || 'No configurado';
  const direccion = dentista.direccion || 'No configurada';
  await ctx.reply(
    `🏥 Perfil de clínica\n\n` +
    `Clínica: ${dentista.clinica || 'No configurada'}\n` +
    `Teléfono: ${telefono}\n` +
    `Dirección: ${direccion}\n` +
    `Ciudad: ${dentista.ciudad || 'Lima'}\n` +
    `Distrito: ${dentista.distrito || 'No configurado'}\n` +
    `Moneda: ${dentista.moneda || 'PEN'}\n\n` +
    `Para actualizarlo:\n/perfil clínica=... | teléfono=... | dirección=... | ciudad=... | distrito=... | moneda=PEN`,
  );

});

// ==========================================
// COMANDO: /reporte
// ==========================================
bot.command('reporte', async (ctx) => {
  const from = ctx.from;
  if (!from) return;

  const nombreDentista = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Doctor';
  const dentista = await supabaseService.getOrCreateDentista(from.id, nombreDentista);
  const ahora = new Date();
  const { desde, hasta } = inicioYFinMesEnLima(ahora);
  const filas = await supabaseService.getReporteMensual(dentista.id, desde.toISOString(), hasta.toISOString());

  const confirmadas = filas.filter((fila) => fila.estado === 'confirmado');
  const pendientes = filas.filter((fila) => fila.estado === 'pendiente' || fila.estado === 'corrigiendo');
  const canceladas = filas.filter((fila) => fila.estado === 'cancelado');
  const totalConfirmado = confirmadas.reduce(
    (total, fila) => total + Number(fila.calculo_costos?.total_neto || 0),
    0,
  );
  const promedioConfirmado = confirmadas.length > 0 ? totalConfirmado / confirmadas.length : 0;
  const serviciosFrecuentes = new Map<string, number>();
  for (const fila of filas) {
    const items = Array.isArray(fila.calculo_costos?.items) ? fila.calculo_costos.items : [];
    for (const item of items) {
      const nombre = typeof item === 'object' && item !== null && 'nombre_servicio' in item
        ? String(item.nombre_servicio)
        : null;
      if (nombre) serviciosFrecuentes.set(nombre, (serviciosFrecuentes.get(nombre) || 0) + 1);
    }
  }
  const topServicios = [...serviciosFrecuentes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const mes = ahora.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' });

  await ctx.reply(
    `📊 Reporte mensual — ${mes}\n\n` +
    `Cotizaciones: ${filas.length}\n` +
    `✅ Emitidas: ${confirmadas.length}\n` +
    `🕒 Pendientes de emisión: ${pendientes.length}\n` +
    `🗑 Descartadas: ${canceladas.length}\n\n` +
    `💰 Total confirmado: ${formatMoney(totalConfirmado, dentista.moneda)}\n` +
    `📈 Promedio por cotización confirmada: ${formatMoney(promedioConfirmado, dentista.moneda)}\n` +
    (topServicios.length > 0
      ? `\n🦷 Tratamientos más solicitados:\n${topServicios.map(([nombre, cantidad]) => `• ${nombre}: ${cantidad}`).join('\n')}`
      : ''),
  );

  const nombreArchivoPdf = `reporte_${ahora.getUTCFullYear()}_${String(ahora.getUTCMonth() + 1).padStart(2, '0')}.pdf`;
  const pdfBuffer = await PDFService.generarReporteMensualPDFDetallado(filas, dentista, desde, hasta);
  await ctx.replyWithDocument(new InputFile(pdfBuffer, nombreArchivoPdf), {
    caption: `📄 Reporte detallado del mes actual: ${filas.length} cotizaciones.`,
  });
});

// ==========================================
// PROCESAMIENTO DE AUDIO / NOTA DE VOZ
// ==========================================
bot.on(['message:voice', 'message:audio'], async (ctx) => {
  const fileId = ctx.message.voice?.file_id || ctx.message.audio?.file_id;
  if (!fileId) return;

  const duracionAudio = ctx.message.voice?.duration || ctx.message.audio?.duration || 0;
  if (duracionAudio > config.maxAudioDurationSeconds) {
    return ctx.reply(`🎙️ La nota de voz supera el límite de ${config.maxAudioDurationSeconds} segundos.`);
  }

  const from = ctx.from;
  if (!from) return;
  const nombreDentista = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Doctor';
  const dentista = await supabaseService.getOrCreateDentista(from.id, nombreDentista);

  const correlationId = correlationIdParaUpdate(ctx.update?.update_id);
  const cotizacionDelUpdate = await supabaseService.getCotizacionByCorrelationId({
    correlationId,
    dentistaId: dentista.id,
  });
  if (cotizacionDelUpdate?.telegram_message_id && cotizacionDelUpdate.telegram_message_id > 0) {
    registrarReintentoYaProcesado(ctx.update?.update_id, cotizacionDelUpdate.id);
    return;
  }

  const replyTo = ctx.message.reply_to_message;
  const cotizacionPrevia = replyTo
    ? await supabaseService.getCotizacionByMessageId({
      telegramMessageId: replyTo.message_id,
      dentistaId: dentista.id,
    })
    : await supabaseService.getLatestCotizacionByDentista(dentista.id);
  const cotizacionEnEdicion = cotizacionPrevia?.estado === 'corrigiendo'
    || Boolean(replyTo && cotizacionPrevia);

  if (!cotizacionEnEdicion) {
    const acceso = await supabaseService.obtenerAccesoSuscripcion(dentista.id);
    if (!acceso.permitido) {
      return ctx.reply(
        acceso.motivo === 'prueba_agotada'
          ? `⏳ Tu prueba gratuita de ${acceso.limite_prueba} cotizaciones emitidas ya terminó. Activa una suscripción para generar nuevas cotizaciones.`
          : '⏳ Tu suscripción no está habilitada para emitir cotizaciones. Revisa el estado de tu suscripción.',
      );
    }
  }
  const catalogoAudio = await supabaseService.getCatalogoServicios(dentista.id);
  const catalogoNombresAudio = catalogoAudio.map((item) => item.nombre_servicio).filter(Boolean);
  if (catalogoNombresAudio.length === 0) {
    return ctx.reply('⚠️ No tienes procedimientos disponibles en tu lista de precios. Revisa o agrega procedimientos desde tu panel antes de generar una cotización.');
  }
  const eventIds: string[] = [];
  const geminiDirectAudio = config.aiExtractionProvider === 'gemini';
  const uso = await supabaseService.registrarUsoIA(
    {
      dentistaId: dentista.id,
      tipoEntrada: 'audio',
      modelo: geminiDirectAudio ? config.aiExtractionModel : config.openaiTranscriptionModel,
      segundosAudio: duracionAudio,
      cotizacionId: cotizacionEnEdicion ? cotizacionPrevia?.id || null : null,
      correlationId,
    },
  );
    if (!uso.allowed) {
    return ctx.reply(uso.reason === 'service_unavailable'
      ? '⚠️ No se pudo validar temporalmente el límite de uso. Intenta nuevamente en unos segundos.'
      : uso.reason === 'daily_limit'
        ? '⏳ Alcanzaste el límite diario de solicitudes. Intenta nuevamente mañana.'
        : '⏳ Alcanzaste el límite temporal de solicitudes. Espera unos minutos e intenta nuevamente.');
  }
  if (uso.event_id) eventIds.push(uso.event_id);

  const loadingMsg = await ctx.reply('🎧 _Escuchando y analizando orden clínica..._', {
    parse_mode: 'Markdown',
  });

  let audioStage = 'telegram_file';
  let textoTranscrito = '';
  let geminiGenerationCompleted = false;
  try {
    const file = await ctx.api.getFile(fileId);
    if (!file.file_path) throw new Error('No se pudo obtener la ruta del audio en Telegram');
    if (typeof file.file_size === 'number' && file.file_size > MAX_AUDIO_BYTES) {
      throw new AudioSizeLimitError();
    }

    audioStage = 'telegram_download';
    const downloadUrl = `https://api.telegram.org/file/bot${config.telegramBotToken}/${file.file_path}`;
    const audioRes = await fetchConTimeout(
      downloadUrl,
      {},
      10000,
      'TELEGRAM_AUDIO_DOWNLOAD_TIMEOUT',
    );
    if (!audioRes.ok) {
      throw new Error(`No se pudo descargar el audio desde Telegram (HTTP ${audioRes.status})`);
    }
    const audioBuffer = await readResponseBytesWithLimit(audioRes);

    let resultadoExtraccion: ResultadoExtraccionIA;
    if (geminiDirectAudio) {
      const mimeType = normalizeGeminiAudioMimeType(
        ctx.message.voice ? 'audio/ogg' : ctx.message.audio?.mime_type,
        file.file_path,
      );
      audioStage = cotizacionEnEdicion
        ? 'ai_correction_gemini_audio_request'
        : 'ai_extraction_gemini_audio_request';
      if (cotizacionEnEdicion && cotizacionPrevia) {
        const anterior = cotizacionPrevia.datos_json as unknown as ExtraccionClinicaDTO;
        const resultadoCorreccionIA = await OpenAIService.corregirExtraccionClinicaDesdeAudio(
          anterior,
          audioBuffer,
          mimeType,
          catalogoNombresAudio,
          {
            stage: 'clinical_correction',
            correlationId,
            tenantId: dentista.id,
            inputKind: 'correction',
          },
        );
        resultadoExtraccion = {
          ...resultadoCorreccionIA,
          extraccion: fusionarCorreccionClinica(anterior, resultadoCorreccionIA.extraccion),
        };
      } else {
        resultadoExtraccion = await OpenAIService.extraerEntidadesClinicasDesdeAudio(
          audioBuffer,
          mimeType,
          catalogoNombresAudio,
          {
            stage: 'clinical_extraction',
            correlationId,
            tenantId: dentista.id,
            inputKind: 'audio',
          },
        );
      }
      geminiGenerationCompleted = true;
      if (uso.event_id) {
        await supabaseService.actualizarMetricasIA(uso.event_id, {
          ...resultadoExtraccion.uso,
          estado: 'completed',
        });
      }
    } else {
      // Ruta vigente de OpenAI: primero transcribe el audio y luego extrae/corrige.
      audioStage = 'openai_transcription';
      const transcripcion = await OpenAIService.transcribirAudio(
        audioBuffer,
        'audio.ogg',
        {
          stage: 'openai_transcription',
          correlationId,
          tenantId: dentista.id,
          inputKind: 'audio',
        },
      );
      if (uso.event_id) {
        await supabaseService.actualizarMetricasIA(uso.event_id, {
          ...transcripcion.uso,
          estado: 'completed',
        });
      }
      textoTranscrito = transcripcion.texto;
      if (!textoTranscrito.trim()) {
        throw new Error('OPENAI_TRANSCRIPTION_EMPTY');
      }
      if (textoTranscrito.length > config.maxTextCharacters) {
        throw new Error(`TRANSCRIBED_TEXT_TOO_LONG: máximo ${config.maxTextCharacters} caracteres`);
      }

      audioStage = 'usage_event_extraction';
      const usoExtraccion = await supabaseService.registrarUsoIA(
        {
          dentistaId: dentista.id,
          tipoEntrada: 'text',
          modelo: config.aiExtractionModel,
          caracteresEntrada: textoTranscrito.length,
          cotizacionId: null,
          correlationId,
        },
      );
      if (!usoExtraccion.allowed) {
        throw new Error('RATE_LIMIT_IA: límite alcanzado después de transcribir');
      }
      if (usoExtraccion.event_id) eventIds.push(usoExtraccion.event_id);

      audioStage = cotizacionEnEdicion ? 'ai_correction_request' : 'ai_extraction_request';
      if (cotizacionEnEdicion && cotizacionPrevia) {
        const anterior = cotizacionPrevia.datos_json as unknown as ExtraccionClinicaDTO;
        const resultadoCorreccionIA = await OpenAIService.corregirExtraccionClinica(
          anterior,
          textoTranscrito,
          catalogoNombresAudio,
          {
            stage: 'clinical_correction',
            correlationId,
            tenantId: dentista.id,
            inputKind: 'correction',
          },
        );
        resultadoExtraccion = {
          ...resultadoCorreccionIA,
          extraccion: fusionarCorreccionClinica(anterior, resultadoCorreccionIA.extraccion),
        };
      } else {
        resultadoExtraccion = await OpenAIService.extraerEntidadesClinicas(
          textoTranscrito,
          catalogoNombresAudio,
          {
            stage: 'clinical_extraction',
            correlationId,
            tenantId: dentista.id,
            inputKind: 'text',
          },
        );
      }
      audioStage = 'usage_metrics_extraction';
      if (usoExtraccion.event_id) {
        await supabaseService.actualizarMetricasIA(usoExtraccion.event_id, {
          ...resultadoExtraccion.uso,
          caracteres_entrada: textoTranscrito.length,
          palabras_entrada: contarPalabras(textoTranscrito),
          estado: 'completed',
        });
      }
    }

    // 3. Procesamiento y respuesta interactiva
      audioStage = 'quotation_processing';
      await procesarYResponderCotizacion(
        ctx,
        resultadoExtraccion.extraccion,
        loadingMsg.message_id,
        cotizacionDelUpdate?.id || (cotizacionEnEdicion ? cotizacionPrevia?.id : undefined),
        correlationId,
        eventIds,
      );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({
      level: 'error',
      event: 'audio_pipeline_failed',
      stage: audioStage,
      correlation_id: correlationId,
      error: errorMessage.slice(0, 1000),
    }));
    if (uso.event_id && (!geminiDirectAudio || !geminiGenerationCompleted)) {
      await supabaseService.actualizarMetricasIA(uso.event_id, { estado: 'failed' });
    }
    if (errorMessage.startsWith('RATE_LIMIT_IA')) {
      return ctx.api.editMessageText(ctx.chat.id, loadingMsg.message_id, '⏳ Se alcanzó el límite temporal de solicitudes de IA. Intenta nuevamente más tarde.');
    }
    if (errorMessage.startsWith('TRANSCRIBED_TEXT_TOO_LONG')) {
      return ctx.api.editMessageText(ctx.chat.id, loadingMsg.message_id, `✂️ La transcripción supera el límite de ${config.maxTextCharacters} caracteres. Envía una nota de voz más breve.`);
    }
    if (error instanceof AudioSizeLimitError || errorMessage === 'AUDIO_TOO_LARGE') {
      return ctx.api.editMessageText(
        ctx.chat.id,
        loadingMsg.message_id,
        '🎙️ La nota de voz supera el límite de 8 MiB. Envía una nota más breve.',
      );
    }
    if (errorMessage === 'OPENAI_TRANSCRIPTION_EMPTY') {
      return ctx.api.editMessageText(ctx.chat.id, loadingMsg.message_id, '🎙️ No se pudo identificar contenido en la nota de voz. Intenta grabarla nuevamente.');
    }
    if (errorMessage === 'GEMINI_AUDIO_UNSUPPORTED_FORMAT') {
      return ctx.api.editMessageText(ctx.chat.id, loadingMsg.message_id, '🎙️ Este formato de audio no es compatible. Envía una nota de voz o un archivo de audio MP3, WAV, OGG, AAC, FLAC, M4A u Opus.');
    }
    if (errorMessage === 'GEMINI_EXTRACTION_EMPTY_CONTENT') {
      return ctx.api.editMessageText(ctx.chat.id, loadingMsg.message_id, '🎙️ No se pudo identificar contenido clínico en la nota de voz. Intenta grabarla nuevamente.');
    }
    if (errorMessage.startsWith('LIMITE_TRATAMIENTOS')) {
      return ctx.api.editMessageText(
        ctx.chat.id,
        loadingMsg.message_id,
        `❌ La cotización supera el máximo de ${config.maxTreatmentItems} tratamientos. Divide la solicitud en varias cotizaciones.`,
      );
    }
    const serviceErrorMessage = mensajeServicioNoEncontrado(error);
    if (serviceErrorMessage) {
      return ctx.api.editMessageText(ctx.chat.id, loadingMsg.message_id, serviceErrorMessage);
    }
    if (await responderConOpcionesClinicas(
      ctx,
      loadingMsg.message_id,
      error,
      textoTranscrito,
      catalogoNombresAudio,
      dentista.id,
    )) return;
    const userError = audioStage.startsWith('ai_correction')
      ? geminiDirectAudio
        ? '🧠 _No se pudo aplicar la corrección de la nota de voz._'
        : '🧠 _La nota de voz se transcribió, pero no se pudo aplicar la corrección._'
      : audioStage.startsWith('ai_extraction')
        ? geminiDirectAudio
          ? '🧠 _No se pudo interpretar la orden clínica de la nota de voz._'
          : '🧠 _La nota de voz se transcribió, pero no se pudo interpretar la orden clínica._'
        : geminiDirectAudio
          ? '🎙️ _No se pudo procesar la nota de voz con Gemini._'
          : '🎙️ _No se pudo transcribir la nota de voz con OpenAI._';
    await ctx.api.editMessageText(
      ctx.chat.id,
      loadingMsg.message_id,
      `${userError}\n\n${mensajeErrorExtraccion(error, textoTranscrito, catalogoNombresAudio)}`
    );
  }
});

// ==========================================
// PROCESAMIENTO DE MENSAJES DE TEXTO
// ==========================================
bot.on('message:text', async (ctx) => {
  const texto = ctx.message.text;
  if (texto.startsWith('/')) return; // Ignorar comandos

  if (texto.length > config.maxTextCharacters) {
    return ctx.reply(`✂️ El mensaje supera el límite de ${config.maxTextCharacters} caracteres. Envía solo la información clínica necesaria.`);
  }

  const from = ctx.from;
  if (!from) return;
  const nombreDentista = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Doctor';
  const dentista = await supabaseService.getOrCreateDentista(from.id, nombreDentista);

  const correlationId = correlationIdParaUpdate(ctx.update?.update_id);
  const cotizacionDelUpdate = await supabaseService.getCotizacionByCorrelationId({
    correlationId,
    dentistaId: dentista.id,
  });
  if (cotizacionDelUpdate?.telegram_message_id && cotizacionDelUpdate.telegram_message_id > 0) {
    registrarReintentoYaProcesado(ctx.update?.update_id, cotizacionDelUpdate.id);
    return;
  }

  const replyTo = ctx.message.reply_to_message;
  let cotizacionPrevia: any = null;

  // 1. Intentar buscar por el message_id al que responde
  if (replyTo) {
    cotizacionPrevia = await supabaseService.getCotizacionByMessageId({
      telegramMessageId: replyTo.message_id,
      dentistaId: dentista.id,
    });
  }

  // 2. Si no se encontró por message_id, solo continuar en modo edición explícito.
  // Una solicitud nueva nunca debe inferirse como edición por palabras ambiguas.
  if (!cotizacionPrevia) {
    const activa = await supabaseService.getLatestCotizacionByDentista(dentista.id);
    if (debeEditarCotizacion({ estado: activa?.estado, tieneCotizacionRespondida: false })) {
      cotizacionPrevia = activa;
    }
  }

  if (!cotizacionPrevia) {
    const acceso = await supabaseService.obtenerAccesoSuscripcion(dentista.id);
    if (!acceso.permitido) {
      return ctx.reply(
        acceso.motivo === 'prueba_agotada'
          ? `⏳ Tu prueba gratuita de ${acceso.limite_prueba} cotizaciones emitidas ya terminó. Activa una suscripción para generar nuevas cotizaciones.`
          : '⏳ Tu suscripción no está habilitada para emitir cotizaciones. Revisa el estado de tu suscripción.',
      );
    }
  }

  const catalogoTexto = await supabaseService.getCatalogoServicios(dentista.id);
  const catalogoNombresTexto = catalogoTexto.map((item) => item.nombre_servicio).filter(Boolean);
  if (catalogoNombresTexto.length === 0) {
    return ctx.reply('⚠️ No tienes procedimientos disponibles en tu lista de precios. Revisa o agrega procedimientos desde tu panel antes de generar una cotización.');
  }

  const uso = await supabaseService.registrarUsoIA(
    {
      dentistaId: dentista.id,
      tipoEntrada: 'text',
      modelo: config.aiExtractionModel,
      caracteresEntrada: texto.length,
      cotizacionId: cotizacionPrevia?.id || null,
      correlationId,
    },
  );
    if (!uso.allowed) {
    return ctx.reply(uso.reason === 'service_unavailable'
      ? '⚠️ No se pudo validar temporalmente el límite de uso. Intenta nuevamente en unos segundos.'
      : uso.reason === 'daily_limit'
        ? '⏳ Alcanzaste el límite diario de solicitudes. Intenta nuevamente mañana.'
        : '⏳ Alcanzaste el límite temporal de solicitudes. Espera unos minutos e intenta nuevamente.');
  }

  // CASO A: Es una respuesta/edición a una cotización existente
  if (cotizacionPrevia) {
    const editMsg = await ctx.reply('✏️ _Aplicando corrección al presupuesto..._', {
      parse_mode: 'Markdown',
    });

    try {
      const extraccionAnterior = cotizacionPrevia.datos_json as unknown as ExtraccionClinicaDTO;
      const resultadoCorreccionIA = await OpenAIService.corregirExtraccionClinica(
        extraccionAnterior,
        texto,
        catalogoNombresTexto,
        {
          stage: 'clinical_correction',
          correlationId,
          tenantId: dentista.id,
          inputKind: 'correction',
        },
      );
      const resultadoCorreccion = {
        ...resultadoCorreccionIA,
        extraccion: fusionarCorreccionClinica(extraccionAnterior, resultadoCorreccionIA.extraccion),
      };
      if (uso.event_id) {
        await supabaseService.actualizarMetricasIA(uso.event_id, {
          ...resultadoCorreccion.uso,
          caracteres_entrada: texto.length,
          palabras_entrada: contarPalabras(texto),
          estado: 'completed',
        });
      }

      await procesarYResponderCotizacion(ctx, resultadoCorreccion.extraccion, editMsg.message_id, cotizacionDelUpdate?.id || cotizacionPrevia.id, correlationId, uso.event_id ? [uso.event_id] : []);
      return;
    } catch (err) {
      if (uso.event_id) await supabaseService.actualizarMetricasIA(uso.event_id, { estado: 'failed' });
      console.error('[Error editando cotización]:', err);
      return ctx.reply('❌ No se pudo aplicar la corrección. Intenta nuevamente.');
    }
  }

  // CASO B: Es una nueva orden clínica en texto
  const loadingMsg = await ctx.reply('🧠 _Analizando tratamiento dental..._', {
    parse_mode: 'Markdown',
  });

  try {
    const resultadoExtraccion = await OpenAIService.extraerEntidadesClinicas(
      texto,
      catalogoNombresTexto,
      {
        stage: 'clinical_extraction',
        correlationId,
        tenantId: dentista.id,
        inputKind: 'text',
      },
    );
    if (uso.event_id) {
      await supabaseService.actualizarMetricasIA(uso.event_id, {
        ...resultadoExtraccion.uso,
        caracteres_entrada: texto.length,
        palabras_entrada: contarPalabras(texto),
        estado: 'completed',
      });
    }
    await procesarYResponderCotizacion(ctx, resultadoExtraccion.extraccion, loadingMsg.message_id, cotizacionDelUpdate?.id, correlationId, uso.event_id ? [uso.event_id] : []);
  } catch (error) {
    if (uso.event_id) await supabaseService.actualizarMetricasIA(uso.event_id, { estado: 'failed' });
    console.error('[Error procesando texto]:', error);
    const serviceErrorMessage = mensajeServicioNoEncontrado(error);
    if (serviceErrorMessage) {
      return ctx.api.editMessageText(ctx.chat.id, loadingMsg.message_id, serviceErrorMessage);
    }
    if (await responderConOpcionesClinicas(
      ctx,
      loadingMsg.message_id,
      error,
      texto,
      catalogoNombresTexto,
      dentista.id,
    )) return;
    await ctx.api.editMessageText(
      ctx.chat.id,
      loadingMsg.message_id,
      mensajeErrorExtraccion(error, texto, catalogoNombresTexto),
    );
  }
});

// ==========================================
// HANDLER: CALLBACK QUERIES (BOTONES)
// ==========================================
bot.on('callback_query:data', async (ctx) => {
  const data = ctx.callbackQuery.data;
  const [action, trackerId, optionIndex] = data.split(':');

  // Deja evidencia persistente de que Telegram entregó el clic y qué acción
  // llegó al webhook. Esto permite distinguir un fallo de botón de un fallo
  // posterior de cotización/PDF sin registrar datos clínicos.
  if (ctx.update?.update_id) {
    await supabaseService.registrarErrorUpdate(
      ctx.update.update_id,
      `callback_received action=${action} tracker_id=${trackerId || 'missing'}`,
    );
  }

  if (action === 'ambiguous') {
    try {
      await ctx.answerCallbackQuery({ text: 'Procesando opción...' });
      const chatId = ctx.chat?.id;
      if (!chatId) return;
      const from = ctx.from;
      const dentista = await supabaseService.getOrCreateDentista(
        from.id,
        [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Odontólogo',
      );
      const index = Number(optionIndex);
      if (!Number.isInteger(index) || index < 0) {
        await ctx.reply('⚠️ La opción seleccionada no es válida. Envía nuevamente el procedimiento.');
        return;
      }
      const solicitud = await supabaseService.claimAmbiguousClinicalRequest(trackerId, dentista.id);
      if (!solicitud || solicitud.chat_id !== chatId || index >= solicitud.candidates.length) {
        await ctx.reply('⚠️ Esta selección ya venció o no corresponde a este chat. Envía nuevamente el procedimiento.');
        return;
      }

      const acceso = await supabaseService.obtenerAccesoSuscripcion(dentista.id);
      if (!acceso.permitido) {
        await ctx.reply('⏳ Tu suscripción no está habilitada para emitir cotizaciones.');
        return;
      }
      const catalogo = await supabaseService.getCatalogoServicios(dentista.id);
      const nombres = catalogo.map((item) => item.nombre_servicio).filter(Boolean);
      const correlationId = crypto.randomUUID();
      const uso = await supabaseService.registrarUsoIA({
        dentistaId: dentista.id,
        tipoEntrada: 'text',
        modelo: config.aiExtractionModel,
        caracteresEntrada: solicitud.original_text.length,
        correlationId,
      });
      if (!uso.allowed) {
        await ctx.reply('⏳ Alcanzaste el límite temporal de solicitudes. Espera unos minutos e intenta nuevamente.');
        return;
      }

      const loading = await ctx.reply('🧠 _Preparando la cotización..._', { parse_mode: 'Markdown' });
      try {
        const seleccionado = solicitud.candidates[index];
        const ordenConfirmada = `${solicitud.original_text}\nProcedimiento seleccionado por el odontólogo: ${seleccionado}`;
        const resultado = await OpenAIService.extraerEntidadesClinicas(
          ordenConfirmada,
          nombres,
          {
            stage: 'clinical_extraction_after_disambiguation',
            correlationId,
            tenantId: dentista.id,
            inputKind: 'text',
          },
        );
        if (uso.event_id) {
          await supabaseService.actualizarMetricasIA(uso.event_id, {
            ...resultado.uso,
            caracteres_entrada: ordenConfirmada.length,
            palabras_entrada: contarPalabras(ordenConfirmada),
            estado: 'completed',
          });
        }
        await procesarYResponderCotizacion(ctx, resultado.extraccion, loading.message_id, undefined, correlationId, uso.event_id ? [uso.event_id] : []);
      } catch (error) {
        if (uso.event_id) await supabaseService.actualizarMetricasIA(uso.event_id, { estado: 'failed' });
        await ctx.api.editMessageText(chatId, loading.message_id, mensajeErrorExtraccion(error, solicitud.original_text, nombres));
      }
    } catch (error) {
      console.error(JSON.stringify({ level: 'error', event: 'ambiguous_clinical_callback_failed', error: serializarError(error).slice(0, 1000) }));
      await ctx.reply('⚠️ No pude procesar esa selección. Envía nuevamente el procedimiento con más detalles.');
    }
  } else if (action === 'confirm') {
    let etapa = 'callback_received';
    let emisionReclamada = false;
    let dentistaId: string | null = null;
    const emisionIntentoId = crypto.randomUUID();
    let entregaIntentada = false;
    let entregaRegistrada = false;
    let pdfTelegramMessageId: number | null = null;
    try {
      // La respuesta visual de Telegram expira rápidamente. Si llega tarde,
      // no debe impedir la generación ni el envío del PDF.
      try {
        await ctx.answerCallbackQuery({ text: '📄 Generando PDF...' });
      } catch (error) {
        console.warn(JSON.stringify({
          level: 'warn',
          event: 'callback_answer_expired',
          tracker_id: trackerId,
          error: error instanceof Error ? error.message : String(error),
        }));
      }

      etapa = 'dentist_lookup';
      const from = ctx.from;
      const dentista = await supabaseService.getOrCreateDentista(
        from.id,
        [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Odontólogo'
      );
      dentistaId = dentista.id;

      etapa = 'quotation_lookup';
      const quotationScope = {
        cotizacionId: trackerId,
        dentistaId: dentista.id,
        telegramChatId: ctx.chat?.id,
      };
      const cotizacionRow = await supabaseService.getCotizacionById(quotationScope);
      if (!cotizacionRow || !cotizacionRow.calculo_costos) {
        await ctx.reply('❌ No se encontró la cotización o no corresponde a tu cuenta. Genera una nueva cotización e inténtalo otra vez.');
        return;
      }

      etapa = 'quotation_emission_claim';
      const resultadoReclamo = await supabaseService.reclamarCotizacionEmision(
        quotationScope,
        emisionIntentoId,
      );
      if (resultadoReclamo.resultado !== 'reclamada') {
        await ctx.reply(mensajeResultadoReclamo(resultadoReclamo));
        return;
      }
      emisionReclamada = true;

      const calculo = cotizacionRow.calculo_costos as unknown as CotizacionCalculadaDTO;
      const paciente = String(calculo.paciente || 'Paciente general').trim() || 'Paciente general';

      etapa = 'pdf_generation';
      const pdfBuffer = await PDFService.generarCotizacionPDF(calculo, dentista);

      etapa = 'document_delivery';
      const nombreArchivo = `Presupuesto_${paciente.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, '_')}.pdf`;
      entregaIntentada = true;
      const sentMessage = await ctx.replyWithDocument(new InputFile(pdfBuffer, nombreArchivo), {
        caption: construirCaptionCotizacionPlano(calculo),
      });
      const telegramMessageId = sentMessage.message_id;
      if (!Number.isSafeInteger(telegramMessageId) || telegramMessageId <= 0) {
        throw new Error('PDF_ENTREGA_SIN_MESSAGE_ID');
      }
      pdfTelegramMessageId = telegramMessageId;
      entregaRegistrada = await supabaseService.registrarEntregaCotizacion(
        quotationScope,
        emisionIntentoId,
        pdfTelegramMessageId,
      );
      if (!entregaRegistrada) throw new Error('PDF_ENTREGA_NO_REGISTRADA');

      etapa = 'quotation_delivery_confirmation';
      const confirmado = await supabaseService.confirmarEntregaCotizacion(
        quotationScope,
        emisionIntentoId,
        pdfTelegramMessageId,
      );
      if (!confirmado) throw new Error('PDF_ENTREGA_NO_CONFIRMADA');
      emisionReclamada = false;
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : String(error);
      console.error(JSON.stringify({
        level: 'error',
        event: 'quotation_pdf_failed',
        stage: etapa,
        tracker_id: trackerId,
        error: mensaje.slice(0, 1000),
      }));
      try {
        await ctx.answerCallbackQuery({ text: 'No se pudo generar el PDF', show_alert: true });
      } catch {
        // La consulta puede haber sido respondida antes del error.
      }
      if (emisionReclamada && dentistaId) {
        const scope = {
          cotizacionId: trackerId,
          dentistaId,
          telegramChatId: ctx.chat?.id,
        };
        if (!entregaIntentada) {
          await supabaseService.liberarCotizacionEmision(scope, emisionIntentoId);
        } else if (entregaRegistrada) {
          // Telegram y la escritura de entrega ya tuvieron éxito. La
          // confirmación puede reconciliarse sin generar otro PDF.
        } else if (debeMarcarEntregaIncierta(error, pdfTelegramMessageId)) {
          await supabaseService.marcarEntregaCotizacionIncierta(
            scope,
            emisionIntentoId,
            pdfTelegramMessageId,
          );
        } else {
          // Telegram rechazó definitivamente la petición antes de aceptar el
          // archivo; el mismo intento puede liberarse para un retry manual.
          await supabaseService.liberarCotizacionEmision(scope, emisionIntentoId);
        }
      }
      if (ctx.update?.update_id) {
        await supabaseService.registrarErrorUpdate(
          ctx.update.update_id,
          `quotation_pdf_failed stage=${etapa}: ${mensaje}`,
        );
      }
      await ctx.reply(
        `❌ No se pudo generar el PDF (etapa: ${etapa}). La cotización sigue disponible; intenta presionar el botón nuevamente.`,
      );
    }
  } else if (action === 'edit') {
    const from = ctx.from;
    const dentista = await supabaseService.getOrCreateDentista(
      from.id,
      [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Odontólogo',
    );
    const updated = await supabaseService.updateCotizacion(
      { cotizacionId: trackerId, dentistaId: dentista.id, telegramChatId: ctx.chat?.id },
      { estado: 'corrigiendo' },
    );
    if (!updated) {
      await ctx.answerCallbackQuery({ text: 'Esta cotización no corresponde a tu cuenta.', show_alert: true });
      return;
    }
    await ctx.answerCallbackQuery({ text: 'Modo edición activado' });

    await ctx.reply(
      '✍️ **Modo Edición Activado**\n\nEnvía aquí tu corrección por texto o nota de voz.\n\nEjemplos: *"El apellido es Castro con Z"* o *"Añade 10% de descuento"*.',
      {
        parse_mode: 'Markdown',
      }
    );
  } else if (action === 'cancel') {
    const from = ctx.from;
    const dentista = await supabaseService.getOrCreateDentista(
      from.id,
      [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Odontólogo',
    );
    const updated = await supabaseService.updateCotizacion(
      { cotizacionId: trackerId, dentistaId: dentista.id, telegramChatId: ctx.chat?.id },
      { estado: 'cancelado' },
    );
    if (!updated) {
      await ctx.answerCallbackQuery({ text: 'Esta cotización no corresponde a tu cuenta.', show_alert: true });
      return;
    }
    await ctx.answerCallbackQuery({ text: 'Cotización descartada' });
    if (ctx.callbackQuery.message) {
      await ctx.api.editMessageText(
        ctx.chat?.id || 0,
        ctx.callbackQuery.message.message_id,
        '🗑 *Cotización descartada.*',
        { parse_mode: 'Markdown' }
      );
    }
  }
});

// ==========================================
// FUNCIÓN AUXILIAR: CALCULO Y RENDERIZADO
// ==========================================
async function procesarYResponderCotizacion(
  ctx: any,
  extraccion: ExtraccionClinicaDTO,
  tempMessageId?: number,
  existingTrackerId?: string,
  correlationId: string = crypto.randomUUID(),
  usageEventIds: string[] = [],
) {
  if (extraccion.items.length > config.maxTreatmentItems) {
    throw new Error(`LIMITE_TRATAMIENTOS: máximo ${config.maxTreatmentItems}`);
  }

  const from = ctx.from;
  const nombreDentista = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Doctor';
  const dentista = await supabaseService.getOrCreateDentista(from.id, nombreDentista);

  // 1. Obtener catálogo y calcular precio determinista
  const [catalogo, aliases] = await Promise.all([
    supabaseService.getCatalogoServicios(dentista.id),
    supabaseService.getAliasesServicios(dentista.id),
  ]);
  const calculo = PricingService.calcularCotizacion(
    extraccion,
    catalogo,
    dentista.moneda || 'PEN',
    aliases,
  );

  // 2. Formatear resumen para Telegram
  const mensaje = construirResumenCotizacionPlano(
    calculo,
    new Date().toLocaleDateString('es-PE'),
  );

  // 3. Guardar o actualizar tracker en base de datos
  let trackerId = existingTrackerId;
  let sentMessage;

  if (tempMessageId) {
    // Si teníamos mensaje de carga, lo editamos o enviamos nuevo
    try {
      await ctx.api.deleteMessage(ctx.chat.id, tempMessageId);
    } catch {
      // Ignorar si no se puede borrar
    }
  }

  if (existingTrackerId) {
    await supabaseService.updateCotizacion(
      { cotizacionId: existingTrackerId, dentistaId: dentista.id, telegramChatId: ctx.chat?.id },
      {
        datos_json: extraccion as unknown as Record<string, unknown>,
        calculo_costos: calculo as unknown as Record<string, unknown>,
        estado: 'pendiente',
        correlation_id: correlationId,
      },
    );
    await supabaseService.asociarEventosConCotizacion(usageEventIds, existingTrackerId, correlationId);
    trackerId = existingTrackerId;
  } else {
    // Creamos temporalmente para obtener ID
    const dummyTracker = await supabaseService.createCotizacionTracker(
      0,
      dentista.id,
      extraccion as unknown as Record<string, unknown>,
      calculo as unknown as Record<string, unknown>,
      correlationId,
    );
    trackerId = dummyTracker.id;
    await supabaseService.asociarEventosConCotizacion(usageEventIds, trackerId, correlationId);
  }

  const keyboard = new InlineKeyboard()
    .text('✅ Confirmar y Crear PDF', `confirm:${trackerId}`)
    .row()
    .text('✏️ Editar Datos', `edit:${trackerId}`)
    .text('🗑 Descartar', `cancel:${trackerId}`);

  sentMessage = await ctx.reply(mensaje, { reply_markup: keyboard });

  // Actualizar el message_id real
  if (sentMessage?.message_id && trackerId) {
    try {
      await supabaseService.updateCotizacion(
        { cotizacionId: trackerId, dentistaId: dentista.id, telegramChatId: ctx.chat?.id },
        { telegram_message_id: sentMessage.message_id },
      );
    } catch (error) {
      // Telegram ya recibió el resumen. Un fallo al enlazar el message_id no
      // debe provocar un 5xx que haga reentregar el update y duplique el chat.
      console.error(JSON.stringify({
        level: 'error',
        event: 'quotation_message_link_failed',
        tracker_id: trackerId,
        error: serializarError(error).slice(0, 1000),
      }));
    }
  }
}
