import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config.ts';
import {
  DentistaRow,
  CatalogoServicioRow,
  AliasServicioRow,
  CotizacionTrackerRow,
  EstadoCotizacion,
  ReporteMensualRow,
  SubscriptionAccess,
} from '../types/database.types.ts';
import {
  EmissionClaimResult,
  normalizarResultadoReclamo,
} from '../../_shared/emission-claim.ts';

interface RegistrarUsoIAParams {
  dentistaId: string;
  tipoEntrada: 'text' | 'audio';
  modelo: string;
  caracteresEntrada?: number;
  segundosAudio?: number;
  cotizacionId?: string | null;
  correlationId?: string | null;
}

interface TelegramUpdateFailure {
  status: 'failed' | 'dead_letter';
  intentos: number;
}

interface AmbiguousClinicalRequest {
  id: string;
  dentista_id: string;
  chat_id: number;
  original_text: string;
  candidates: string[];
}

export interface CotizacionScope {
  cotizacionId: string;
  dentistaId: string;
  telegramChatId?: number;
}

interface CotizacionCorrelationScope {
  correlationId: string;
  dentistaId: string;
}

interface CotizacionMessageScope {
  telegramMessageId: number;
  dentistaId: string;
}

class SupabaseService {
  private client: SupabaseClient;

  constructor() {
    this.client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: { persistSession: false },
    });
  }

  async getOrCreateDentista(
    idTelegram: number,
    nombre: string,
    clinica = 'Consultorio Dental'
  ): Promise<DentistaRow> {
    const { data, error } = await this.client.rpc('obtener_o_crear_dentista_onboarding', {
      p_id_telegram: idTelegram,
      p_nombre: nombre,
      p_clinica: clinica,
    });

    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'dentist_onboarding_failed',
        error: error.message,
      }));
      throw error;
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== 'object' || typeof (row as Record<string, unknown>).id !== 'string') {
      throw new Error('DENTISTA_ONBOARDING_INCOMPLETO');
    }
    return row as DentistaRow;
  }

  async obtenerAccesoSuscripcion(dentistaId: string): Promise<SubscriptionAccess> {
    const { data, error } = await this.client.rpc('obtener_acceso_suscripcion', {
      p_dentista_id: dentistaId,
    });
    if (error) {
      console.error('[SupabaseService] Error comprobando suscripción:', error);
      // La autorización comercial debe fallar cerrada. La consulta directa
      // no participa en la decisión para evitar dos fuentes de verdad.
      return this.normalizarAccesoSuscripcion({
        permitido: false,
        motivo: 'error_acceso',
        estado: null,
        cotizaciones_emitidas: 0,
        limite_prueba: 30,
        fecha_fin: null,
      });
    }
    const row = Array.isArray(data) ? data[0] : data;
    return this.normalizarAccesoSuscripcion({
      permitido: Boolean(row?.permitido),
      motivo: row?.motivo || 'sin_suscripcion',
      estado: row?.estado || null,
      cotizaciones_emitidas: Number(row?.cotizaciones_emitidas || 0),
      limite_prueba: Number(row?.limite_prueba || 30),
      fecha_fin: row?.fecha_fin || null,
    });
  }

  private normalizarAccesoSuscripcion(row: Record<string, unknown>): SubscriptionAccess {
    return {
      permitido: Boolean(row.permitido),
      motivo: (row.motivo || 'sin_suscripcion') as SubscriptionAccess['motivo'],
      estado: (row.estado || null) as SubscriptionAccess['estado'],
      cotizaciones_emitidas: Number(row.cotizaciones_emitidas || 0),
      limite_prueba: Number(row.limite_prueba || 30),
      fecha_fin: (row.fecha_fin || null) as string | null,
    };
  }

  async getCatalogoServicios(dentistaId: string): Promise<CatalogoServicioRow[]> {
    const { data, error } = await this.client
      .from('catalogo_servicios')
      .select('*')
      .eq('dentista_id', dentistaId)
      .eq('activo', true);

    if (error) {
      console.error('[SupabaseService] Error obteniendo catálogo:', error);
      throw error;
    }

    return (data || []) as CatalogoServicioRow[];
  }

  async getAliasesServicios(dentistaId: string): Promise<AliasServicioRow[]> {
    const { data, error } = await this.client
      .from('catalogo_servicios_aliases')
      .select('id, dentista_id, servicio_id, alias, alias_normalizado, activo, created_at')
      .eq('dentista_id', dentistaId)
      .eq('activo', true);

    if (error) {
      console.error('[SupabaseService] Error obteniendo aliases del catálogo:', error);
      throw error;
    }

    return (data || []) as AliasServicioRow[];
  }

  async createAmbiguousClinicalRequest(
    dentistaId: string,
    chatId: number,
    sourceMessageId: number,
    originalText: string,
    candidates: string[],
  ): Promise<string> {
    const { data, error } = await this.client
      .from('ambiguous_clinical_requests')
      .insert({
        dentista_id: dentistaId,
        chat_id: chatId,
        source_message_id: sourceMessageId,
        original_text: originalText,
        candidates,
      })
      .select('id')
      .single();
    if (error) throw error;
    return data.id as string;
  }

  async claimAmbiguousClinicalRequest(
    requestId: string,
    dentistaId: string,
  ): Promise<AmbiguousClinicalRequest | null> {
    const { data, error } = await this.client
      .from('ambiguous_clinical_requests')
      .update({ status: 'used', used_at: new Date().toISOString() })
      .eq('id', requestId)
      .eq('dentista_id', dentistaId)
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .select('id, dentista_id, chat_id, original_text, candidates')
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return data as AmbiguousClinicalRequest;
  }

  async actualizarEstadoServicio(
    dentistaId: string,
    identificador: string,
    activo: boolean,
  ): Promise<CatalogoServicioRow> {
    const { data: catalogo, error: catalogoError } = await this.client
      .from('catalogo_servicios')
      .select('*')
      .eq('dentista_id', dentistaId);

    if (catalogoError) throw catalogoError;
    const normalizar = (valor: string) => valor
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    const query = normalizar(identificador);
    const coincidencias = (catalogo || []).filter((servicio) => {
      const codigo = normalizar(servicio.codigo);
      const nombre = normalizar(servicio.nombre_servicio);
      return codigo === query || nombre === query;
    });

    if (coincidencias.length === 0) throw new Error(`SERVICIO_NO_ENCONTRADO: ${identificador}`);
    if (coincidencias.length > 1) throw new Error(`SERVICIO_AMBIGUO: ${identificador}`);

    const { data, error } = await this.client
      .from('catalogo_servicios')
      .update({ activo })
      .eq('id', coincidencias[0].id)
      .eq('dentista_id', dentistaId)
      .select('*')
      .single();

    if (error) throw error;
    return data as CatalogoServicioRow;
  }

  async reclamarUpdateTelegram(updateId: number): Promise<{ reclamado: boolean; deadLetter: boolean; intentos: number }> {
    const { data, error } = await this.client.rpc('reclamar_update_telegram', {
      p_update_id: updateId,
    });

    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'telegram_update_claim_failed',
        update_id: updateId,
        error: error.message,
      }));
      throw error;
    }

    const result = Array.isArray(data) ? data[0] : data;
    if (!result) throw new Error('TELEGRAM_UPDATE_CLAIM_EMPTY_RESULT');
    return {
      reclamado: result.reclamado === true,
      deadLetter: result.dead_letter === true,
      intentos: Number(result.intentos),
    };
  }

  async registrarUsoIA(
    params: RegistrarUsoIAParams,
  ): Promise<{ allowed: boolean; event_id?: string; reason?: 'window_limit' | 'daily_limit' | 'service_unavailable' }> {
    const {
      dentistaId,
      tipoEntrada,
      modelo,
      caracteresEntrada = 0,
      segundosAudio = 0,
      cotizacionId = null,
      correlationId = null,
    } = params;
    const audioSeconds = Number.isFinite(segundosAudio)
      ? Math.max(0, Math.trunc(segundosAudio))
      : 0;
    const { data, error } = await this.client.rpc('registrar_uso_ia', {
      p_dentista_id: dentistaId,
      p_tipo_entrada: tipoEntrada,
      p_modelo: modelo,
      p_caracteres_entrada: caracteresEntrada,
      p_segundos_audio: audioSeconds,
      p_cotizacion_id: cotizacionId,
      p_correlation_id: correlationId,
    });

    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'ai_usage_limit_check_failed',
        dentista_id: dentistaId,
        error: error.message,
      }));
      // Fail closed: ante una caída del control de abuso no llamamos a IA.
      return { allowed: false, reason: 'service_unavailable' };
    }
    return data as { allowed: boolean; event_id?: string; reason?: 'window_limit' | 'daily_limit' | 'service_unavailable' };
  }

  async asociarEventosConCotizacion(
    eventIds: string[],
    cotizacionId: string,
    correlationId: string,
  ): Promise<void> {
    if (eventIds.length === 0) return;
    const { error } = await this.client
      .from('ai_usage_events')
      .update({ cotizacion_id: cotizacionId, correlation_id: correlationId })
      .in('id', eventIds);

    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'ai_usage_events_association_failed',
        cotizacion_id: cotizacionId,
        error: error.message,
      }));
    }
  }

  async actualizarMetricasIA(
    eventId: string,
    metrics: {
      provider?: 'openai' | 'gemini';
      request_id?: string | null;
      input_tokens?: number | null;
      output_tokens?: number | null;
      total_tokens?: number | null;
      caracteres_entrada?: number;
      palabras_entrada?: number;
      estado?: 'completed' | 'failed';
    },
  ): Promise<void> {
    const { request_id, provider, ...restMetrics } = metrics;
    const { error } = await this.client
      .from('ai_usage_events')
      .update({
        ...restMetrics,
        ...(request_id !== undefined && provider !== 'gemini'
          ? { openai_request_id: request_id }
          : {}),
      })
      .eq('id', eventId);

    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'ai_usage_metrics_update_failed',
        usage_event_id: eventId,
        error: error.message,
      }));
    }
  }

  async marcarUpdateProcesado(updateId: number): Promise<void> {
    const { error } = await this.client
      .from('telegram_webhook_updates')
      // Conservamos last_error como rastro diagnóstico del procesamiento.
      // Los updates nuevos empiezan con null y solo se escribe si ocurre un error
      // o si una etapa crítica necesita dejar evidencia para observabilidad.
      .update({
        status: 'processed',
        processed_at: new Date().toISOString(),
        processing_started_at: null,
      })
      .eq('update_id', updateId);

    if (error) throw error;
  }

  async marcarUpdateFallido(updateId: number, errorMessage: string): Promise<TelegramUpdateFailure | null> {
    const { data, error } = await this.client.rpc('registrar_fallo_update_telegram', {
      p_update_id: updateId,
      p_error: errorMessage.slice(0, 1000),
    });

    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'telegram_update_failure_mark_failed',
        update_id: updateId,
        error: error.message,
      }));
      return null;
    }
    const result = Array.isArray(data) ? data[0] : data;
    if (!result) return null;
    return { status: result.status, intentos: Number(result.intentos) };
  }

  async registrarErrorUpdate(updateId: number, errorMessage: string): Promise<void> {
    const { error } = await this.client
      .from('telegram_webhook_updates')
      .update({ last_error: errorMessage.slice(0, 1000) })
      .eq('update_id', updateId);

    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'telegram_update_error_detail_failed',
        update_id: updateId,
        error: error.message,
      }));
    }
  }

  async actualizarPerfilDentista(
    dentistaId: string,
    updates: {
      clinica?: string;
      telefono_display?: string;
      direccion?: string;
      ciudad?: string;
      distrito?: string;
      moneda?: 'PEN' | 'USD' | 'EUR';
    }
  ): Promise<DentistaRow> {
    const { data, error } = await this.client
      .from('dentistas')
      .update(updates)
      .eq('id', dentistaId)
      .select('*')
      .single();

    if (error) {
      console.error('[SupabaseService] Error actualizando perfil:', error);
      throw error;
    }

    return data as DentistaRow;
  }

  async getReporteMensual(
    dentistaId: string,
    desde: string,
    hasta: string
  ): Promise<ReporteMensualRow[]> {
    const { data, error } = await this.client
      .from('cotizaciones_tracker')
      .select('estado, calculo_costos, fecha_creacion')
      .eq('dentista_id', dentistaId)
      .gte('fecha_creacion', desde)
      .lt('fecha_creacion', hasta)
      .order('fecha_creacion', { ascending: false });

    if (error) {
      console.error('[SupabaseService] Error obteniendo reporte mensual:', error);
      throw error;
    }

    return (data || []) as ReporteMensualRow[];
  }

  async createCotizacionTracker(
    telegramMessageId: number,
    dentistaId: string,
    datosJson: Record<string, unknown>,
    calculoCostos: Record<string, unknown>,
    correlationId: string,
  ): Promise<CotizacionTrackerRow> {
    const { data, error } = await this.client
      .from('cotizaciones_tracker')
      .insert({
        telegram_message_id: telegramMessageId,
        dentista_id: dentistaId,
        datos_json: datosJson,
        calculo_costos: calculoCostos,
        estado: 'pendiente',
        correlation_id: correlationId,
      })
      .select('*')
      .single();

    if (error) {
      console.error('[SupabaseService] Error guardando cotización:', error);
      throw error;
    }

    return data as CotizacionTrackerRow;
  }

  async getCotizacionById(scope: CotizacionScope): Promise<CotizacionTrackerRow | null> {
    const { data, error } = await this.client
      .from('cotizaciones_tracker')
      .select('*')
      .eq('id', scope.cotizacionId)
      .eq('dentista_id', scope.dentistaId)
      .maybeSingle();

    if (error) {
      console.error('[SupabaseService] Error buscando cotización por ID:', error);
      return null;
    }

    return data as CotizacionTrackerRow | null;
  }

  async getCotizacionByCorrelationId(scope: CotizacionCorrelationScope): Promise<CotizacionTrackerRow | null> {
    const { data, error } = await this.client
      .from('cotizaciones_tracker')
      .select('*')
      .eq('correlation_id', scope.correlationId)
      .eq('dentista_id', scope.dentistaId)
      .order('fecha_creacion', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('[SupabaseService] Error buscando cotización por correlación:', error);
      return null;
    }

    return data as CotizacionTrackerRow | null;
  }

  async getCotizacionByMessageId(scope: CotizacionMessageScope): Promise<CotizacionTrackerRow | null> {
    const { data, error } = await this.client
      .from('cotizaciones_tracker')
      .select('*')
      .eq('telegram_message_id', scope.telegramMessageId)
      .eq('dentista_id', scope.dentistaId)
      .order('fecha_creacion', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('[SupabaseService] Error buscando cotización por MessageId:', error);
      return null;
    }

    return data as CotizacionTrackerRow | null;
  }

  async getLatestCotizacionByDentista(dentistaId: string): Promise<CotizacionTrackerRow | null> {
    const { data, error } = await this.client
      .from('cotizaciones_tracker')
      .select('*')
      .eq('dentista_id', dentistaId)
      .in('estado', ['pendiente', 'corrigiendo'])
      .order('fecha_actualizacion', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('[SupabaseService] Error buscando última cotización:', error);
      return null;
    }

    return data as CotizacionTrackerRow | null;
  }

  async updateCotizacion(
    scope: CotizacionScope,
    updates: {
      telegram_message_id?: number;
      datos_json?: Record<string, unknown>;
      calculo_costos?: Record<string, unknown>;
      estado?: EstadoCotizacion;
      pdf_url?: string;
      correlation_id?: string;
    }
  ): Promise<CotizacionTrackerRow | null> {
    const { data, error } = await this.client
      .from('cotizaciones_tracker')
      .update(updates)
      .eq('id', scope.cotizacionId)
      .eq('dentista_id', scope.dentistaId)
      .select('*')
      .maybeSingle();

    if (error) {
      console.error('[SupabaseService] Error actualizando cotización:', error);
      throw error;
    }

    return data as CotizacionTrackerRow | null;
  }

  async reclamarCotizacionEmision(
    scope: CotizacionScope,
    intentoId: string,
  ): Promise<EmissionClaimResult> {
    const { data, error } = await this.client.rpc('reclamar_cotizacion_emision_v3', {
      p_cotizacion_id: scope.cotizacionId,
      p_dentista_id: scope.dentistaId,
      p_intento_id: intentoId,
    });
    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'quotation_emission_claim_failed',
        cotizacion_id: scope.cotizacionId,
        error: error.message,
      }));
      return {
        resultado: 'error_acceso',
        cotizaciones_confirmadas: 0,
        emisiones_reservadas: 0,
        limite_prueba: 30,
        estado_suscripcion: null,
      };
    }
    return normalizarResultadoReclamo(data);
  }

  async liberarCotizacionEmision(scope: CotizacionScope, intentoId: string): Promise<boolean> {
    const { data, error } = await this.client.rpc('liberar_cotizacion_emision_v2', {
      p_cotizacion_id: scope.cotizacionId,
      p_dentista_id: scope.dentistaId,
      p_intento_id: intentoId,
    });
    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'quotation_emission_release_failed',
        cotizacion_id: scope.cotizacionId,
        error: error.message,
      }));
      return false;
    }
    return data === true;
  }

  async registrarEntregaCotizacion(
    scope: CotizacionScope,
    intentoId: string,
    pdfTelegramMessageId: number,
  ): Promise<boolean> {
    const { data, error } = await this.client.rpc('registrar_entrega_cotizacion', {
      p_cotizacion_id: scope.cotizacionId,
      p_dentista_id: scope.dentistaId,
      p_intento_id: intentoId,
      p_pdf_telegram_message_id: pdfTelegramMessageId,
    });
    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'quotation_delivery_record_failed',
        cotizacion_id: scope.cotizacionId,
        error: error.message,
      }));
      throw error;
    }
    return data === true;
  }

  async confirmarEntregaCotizacion(
    scope: CotizacionScope,
    intentoId: string,
    pdfTelegramMessageId: number,
  ): Promise<boolean> {
    const { data, error } = await this.client.rpc('confirmar_entrega_cotizacion', {
      p_cotizacion_id: scope.cotizacionId,
      p_dentista_id: scope.dentistaId,
      p_intento_id: intentoId,
      p_pdf_telegram_message_id: pdfTelegramMessageId,
    });
    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'quotation_delivery_confirmation_failed',
        cotizacion_id: scope.cotizacionId,
        error: error.message,
      }));
      throw error;
    }
    return data === true;
  }

  async marcarEntregaCotizacionIncierta(
    scope: CotizacionScope,
    intentoId: string,
    pdfTelegramMessageId?: number | null,
  ): Promise<boolean> {
    const { data, error } = await this.client.rpc('marcar_entrega_cotizacion_incierta', {
      p_cotizacion_id: scope.cotizacionId,
      p_dentista_id: scope.dentistaId,
      p_intento_id: intentoId,
      p_pdf_telegram_message_id: pdfTelegramMessageId ?? null,
    });
    if (error) {
      console.error(JSON.stringify({
        level: 'error',
        event: 'quotation_delivery_uncertain_mark_failed',
        cotizacion_id: scope.cotizacionId,
        error: error.message,
      }));
      return false;
    }
    return data === true;
  }
}

export const supabaseService = new SupabaseService();
