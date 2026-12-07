import { webhookCallback } from 'grammy';
import { bot, enviarCotizacionPDFDesdePanel } from './bot.ts';
import { supabaseService } from './services/supabase.service.ts';
import { config } from './config.ts';
import { validarSecretoTelegram } from './utils/telegram-secret.ts';
import {
  respuestaTrasFalloWebhook,
  respuestaWebhook,
} from './utils/telegram-webhook.ts';
import {
  verifyInternalPdfRequest,
} from '../_shared/internal-request-auth.ts';
import { captureSentryException } from '../_shared/observability.ts';

const handleUpdate = webhookCallback(bot, 'std/http', {
  secretToken: config.telegramSecretToken || undefined,
});

function serializarError(error: unknown): string {
  if (error instanceof Error) return error.stack || error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function mensajeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message || 'Error interno');
  }
  return 'Error interno de procesamiento';
}

function obtenerChatId(update: any): number | null {
  const chatId = update?.message?.chat?.id
    ?? update?.edited_message?.chat?.id
    ?? update?.callback_query?.message?.chat?.id
    ?? update?.my_chat_member?.chat?.id;
  return Number.isInteger(chatId) ? chatId : null;
}

async function notificarFalloProcesamiento(update: any): Promise<void> {
  const chatId = obtenerChatId(update);
  if (chatId === null) return;
  try {
    await bot.api.sendMessage(
      chatId,
      '⚠️ No pude completar esta solicitud por un problema temporal. Tu mensaje no se perdió; intenta enviarlo nuevamente en unos segundos.',
    );
  } catch (notificationError) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'telegram_failure_notification_failed',
      error: serializarError(notificationError),
    }));
  }
}

async function marcarUpdateProcesadoSinReentregar(updateId: number): Promise<void> {
  try {
    await supabaseService.marcarUpdateProcesado(updateId);
    return;
  } catch (firstError) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'telegram_update_mark_processed_failed',
      update_id: updateId,
      attempt: 1,
      error: serializarError(firstError).slice(0, 1000),
    }));
  }

  try {
    await supabaseService.marcarUpdateProcesado(updateId);
    return;
  } catch (secondError) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'telegram_update_mark_processed_retry_failed',
      update_id: updateId,
      attempt: 2,
      error: serializarError(secondError).slice(0, 1000),
    }));
  }

  try {
    await supabaseService.marcarUpdateFallido(
      updateId,
      'El procesamiento terminó, pero no se pudo registrar el estado processed',
    );
  } catch (failureError) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'telegram_update_mark_processed_fallback_failed',
      update_id: updateId,
      error: serializarError(failureError).slice(0, 1000),
    }));
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // Health check endpoint
  if (req.method === 'GET') {
    return new Response(
      JSON.stringify({
        status: 'online',
        service: 'DentoBot Telegram Webhook',
        timestamp: new Date().toISOString(),
      }),
      {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  }

  // Webhook POST from Telegram
  if (req.method === 'POST') {
    if (req.headers.has('x-dentobot-internal-key')) {
      console.warn(JSON.stringify({
        level: 'warn',
        event: 'internal_pdf_request_legacy_credential_rejected',
      }));
      return new Response(JSON.stringify({ error: 'Invalid internal request' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const hasInternalHeaders = Boolean(
      req.headers.get('x-dentobot-internal-timestamp')
      || req.headers.get('x-dentobot-internal-signature'),
    );
    if (hasInternalHeaders) {
      try {
        const rawBody = await req.text();
        let body: unknown;
        try {
          body = JSON.parse(rawBody) as unknown;
        } catch {
          return new Response(JSON.stringify({ error: 'Invalid internal request' }), { status: 400 });
        }
        const internalSecret = Deno.env.get('DENTOBOT_INTERNAL_HMAC_SECRET')?.trim() || '';
        const verification = await verifyInternalPdfRequest({
          secret: internalSecret,
          timestampHeader: req.headers.get('x-dentobot-internal-timestamp'),
          signatureHeader: req.headers.get('x-dentobot-internal-signature'),
          body,
        });
        const internalRequest = verification.valid ? verification.request : null;
        if (!internalRequest) {
          console.warn(JSON.stringify({
            level: 'warn',
            event: 'internal_pdf_request_rejected',
            reason: verification.reason || 'invalid_internal_request',
          }));
          return new Response(JSON.stringify({ error: 'Invalid internal request' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        await enviarCotizacionPDFDesdePanel({
          cotizacionId: internalRequest.tracker_id,
          dentistaId: internalRequest.tenant_id,
          telegramChatId: internalRequest.telegram_user_id,
        });
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      } catch (error) {
        void captureSentryException(error, {
          functionName: 'telegram-bot',
          stage: 'mini_app_pdf_delivery',
        }).catch(() => undefined);
        console.error(JSON.stringify({ level: 'error', event: 'mini_app_pdf_delivery_failed', error: serializarError(error) }));
        return new Response(JSON.stringify({ error: 'No se pudo generar o enviar el PDF.' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
      }
    }

    if (!validarSecretoTelegram(
      config.telegramSecretToken,
      req.headers.get('x-telegram-bot-api-secret-token'),
    )) {
      console.warn(JSON.stringify({
        level: 'warn',
        event: 'telegram_webhook_invalid_secret',
      }));
      return new Response(JSON.stringify({ error: 'Invalid webhook secret' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    let updateId: number | null = null;
    let update: any = null;
    try {
      update = await req.clone().json();
      if (!Number.isInteger(update?.update_id)) {
        return new Response(JSON.stringify({ error: 'Invalid Telegram update_id' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      updateId = update.update_id;

      const claim = await supabaseService.reclamarUpdateTelegram(update.update_id);
      if (!claim.reclamado) {
        console.log(JSON.stringify({
          level: 'info',
          event: 'telegram_update_duplicate_ignored',
          update_id: update.update_id,
        }));
        return new Response(JSON.stringify({ ok: true, duplicate: true, dead_letter: claim.deadLetter }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const response = await handleUpdate(req);
      if (response.status >= 500) {
        const errorText = `Webhook response status ${response.status}`;
        const failure = await supabaseService.marcarUpdateFallido(update.update_id, errorText);
        if (failure?.intentos === 1) await notificarFalloProcesamiento(update);
        return respuestaTrasFalloWebhook(failure);
      } else {
        // La respuesta del handler ya fue exitosa para Telegram. Un fallo
        // administrativo al marcar el update no debe emitir un error al
        // usuario ni provocar un reintento de un efecto ya entregado.
        await marcarUpdateProcesadoSinReentregar(update.update_id);
      }
      return response;
    } catch (err) {
      void captureSentryException(err, {
        functionName: 'telegram-bot',
        stage: 'webhook',
      }).catch(() => undefined);
      const errorText = mensajeError(err);
      let failure: Awaited<ReturnType<typeof supabaseService.marcarUpdateFallido>> = null;
      if (updateId !== null) {
        failure = await supabaseService.marcarUpdateFallido(updateId, errorText);
        if (failure?.intentos === 1) await notificarFalloProcesamiento(update);
      }
      console.error(JSON.stringify({
        level: 'error',
        event: 'telegram_webhook_error',
        error: serializarError(err),
      }));
      return respuestaTrasFalloWebhook(failure);
    }
  }

  return new Response('Method Not Allowed', { status: 405 });
});
