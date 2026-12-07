import { PDFDocument, PDFImage, PDFPage, PDFFont, rgb, StandardFonts } from 'pdf-lib';
import fontkit from 'https://esm.sh/@pdf-lib/fontkit@1.1.1?target=denonext';
import { CotizacionCalculadaDTO } from '../types/clinical.types.ts';
import { DentistaRow, ReporteMensualRow, etiquetaEstadoCotizacion } from '../types/database.types.ts';
import { DENTOBOT_LOGO_BASE64 } from '../assets/logo.ts';
import { INTER_REGULAR_BASE64, INTER_SEMIBOLD_BASE64 } from '../assets/fonts.ts';
import { currencySymbol, formatMoney } from '../utils/currency.ts';
import { fetchConTimeout } from '../utils/fetch-timeout.ts';
import { config } from '../config.ts';
import { renderizarEditorialAiry } from './pdf.design-preview.ts';

function dividirTextoPorAncho(texto: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let lineaActual = '';

  for (const palabra of palabras) {
    if (font.widthOfTextAtSize(palabra, size) > maxWidth) {
      if (lineaActual) {
        lineas.push(lineaActual);
        lineaActual = '';
      }
      let fragmento = '';
      for (const caracter of palabra) {
        const candidato = `${fragmento}${caracter}`;
        if (font.widthOfTextAtSize(candidato, size) <= maxWidth || !fragmento) {
          fragmento = candidato;
        } else {
          lineas.push(fragmento);
          fragmento = caracter;
        }
      }
      lineaActual = fragmento;
      continue;
    }
    const candidata = lineaActual ? `${lineaActual} ${palabra}` : palabra;
    if (font.widthOfTextAtSize(candidata, size) <= maxWidth || !lineaActual) {
      lineaActual = candidata;
    } else {
      lineas.push(lineaActual);
      lineaActual = palabra;
    }
  }

  if (lineaActual) lineas.push(lineaActual);
  return lineas;
}

function colorPrimarioPorPaleta(paleta?: string) {
  switch (paleta) {
    case 'azul-profesional': return rgb(0.05, 0.43, 0.99);
    case 'azul-marino': return rgb(0.07, 0.21, 0.36);
    case 'terracota': return rgb(0.78, 0.36, 0.23);
    case 'verde-esmeralda':
    default: return rgb(0.06, 0.46, 0.43);
  }
}

function deduplicarValores(valores: Array<string | null | undefined>): string[] {
  const vistos = new Set<string>();
  return valores
    .filter((valor): valor is string => Boolean(valor?.trim()))
    .map((valor) => valor.trim())
    .filter((valor) => {
      const clave = valor.toLocaleLowerCase('es-PE');
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    });
}

function formatearCelularPeru(valor: string | null | undefined): string | null {
  const original = valor?.trim();
  if (!original) return null;

  const digitos = original.replace(/\D/g, '');
  const celularLocal = digitos.length === 11 && digitos.startsWith('51')
    ? digitos.slice(2)
    : digitos;

  if (celularLocal.length === 9) {
    return `${celularLocal.slice(0, 3)} ${celularLocal.slice(3, 6)} ${celularLocal.slice(6)}`;
  }

  return original.replace(/^\+?51[\s-]*/u, '').trim() || original;
}

function datosClinica(dentista: DentistaRow): { telefono: string | null; direccion: string | null } {
  const direccion = deduplicarValores([
    dentista.direccion,
    dentista.distrito,
    dentista.ciudad,
  ]).join(', ');

  return {
    telefono: formatearCelularPeru(dentista.telefono_display || dentista.telefono),
    direccion: direccion || null,
  };
}

function fechaLima(date: Date): string {
  return date.toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function bytesDesdeBase64(valor: string): Uint8Array {
  const binario = atob(valor);
  return Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0));
}

async function cargarLogoPersonalizado(
  pdfDoc: PDFDocument,
  storagePath: string | null | undefined,
): Promise<PDFImage | null> {
  if (!storagePath) return null;

  try {
    const path = storagePath.split('/').map(encodeURIComponent).join('/');
    const response = await fetchConTimeout(
      `${config.supabaseUrl}/storage/v1/object/dentist-logos/${path}`,
      {
        headers: {
          apikey: config.supabaseServiceRoleKey,
          Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
        },
      },
      8000,
      'SUPABASE_LOGO_DOWNLOAD_TIMEOUT',
    );
    if (!response.ok) {
      console.warn(JSON.stringify({ level: 'warn', event: 'custom_logo_download_failed', status: response.status }));
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (contentType.includes('png')) return await pdfDoc.embedPng(bytes);
    if (contentType.includes('jpeg') || contentType.includes('jpg')) return await pdfDoc.embedJpg(bytes);

    console.warn(JSON.stringify({ level: 'warn', event: 'custom_logo_unsupported_type', content_type: contentType }));
  } catch (error) {
    console.warn(JSON.stringify({
      level: 'warn',
      event: 'custom_logo_load_failed',
      error: error instanceof Error ? error.message : String(error),
    }));
  }
  return null;
}

export class PDFService {
  static async generarReporteMensualPDFDetallado(
    filas: ReporteMensualRow[],
    dentista: DentistaRow,
    desde: Date,
    hasta: Date,
  ): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.create();
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const azul = colorPrimarioPorPaleta(dentista.paleta_color);
    const gris = rgb(0.2, 0.25, 0.3);
    const claro = rgb(0.95, 0.96, 0.98);
    const borde = rgb(0.85, 0.88, 0.92);
    const texto = rgb(0.15, 0.15, 0.15);
    const paginas: Array<{ page: ReturnType<typeof pdfDoc.addPage>; y: number }> = [];

    const nuevaPagina = (detalle = false) => {
      const page = pdfDoc.addPage([595.28, 841.89]);
      let y = 790;
      page.drawRectangle({ x: 40, y: 730, width: 515, height: 70, color: azul });
      page.drawText(detalle ? 'DETALLE DE COTIZACIONES' : 'REPORTE MENSUAL', {
        x: 58, y: 765, size: 17, font: fontBold, color: rgb(1, 1, 1),
      });
      page.drawText(dentista.clinica || 'Consultorio odontologico', {
        x: 58, y: 744, size: 9, font: fontRegular, color: rgb(0.9, 0.95, 1),
      });
      page.drawText(desde.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' }), {
        x: 430, y: 765, size: 9, font: fontRegular, color: rgb(1, 1, 1),
      });
      y = 705;
      paginas.push({ page, y });
      return paginas[paginas.length - 1];
    };

    const resumen = nuevaPagina();
    const confirmadas = filas.filter((fila) => fila.estado === 'confirmado');
    const pendientes = filas.filter((fila) => fila.estado === 'pendiente' || fila.estado === 'corrigiendo');
    const canceladas = filas.filter((fila) => fila.estado === 'cancelado');
    const totalConfirmado = confirmadas.reduce((sum, fila) => sum + Number(fila.calculo_costos?.total_neto || 0), 0);
    const totalPotencial = filas
      .filter((fila) => fila.estado === 'pendiente' || fila.estado === 'corrigiendo')
      .reduce((sum, fila) => sum + Number(fila.calculo_costos?.total_neto || 0), 0);
    const promedio = confirmadas.length ? totalConfirmado / confirmadas.length : 0;
    const descuentos = filas.reduce((sum, fila) => sum + Number(fila.calculo_costos?.monto_descuento || 0), 0);
    const totalTratamientos = filas.reduce((sum, fila) => sum + (fila.calculo_costos?.items?.length || 0), 0);
    const servicios = new Map<string, number>();
    for (const fila of filas) {
      for (const item of fila.calculo_costos?.items || []) {
        if (typeof item === 'object' && item !== null && 'nombre_servicio' in item) {
          const nombre = String(item.nombre_servicio);
          servicios.set(nombre, (servicios.get(nombre) || 0) + 1);
        }
      }
    }
    const topServicios = [...servicios.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const tasaConfirmacion = filas.length ? (confirmadas.length / filas.length) * 100 : 0;

    resumen.page.drawText(`Periodo: ${desde.toLocaleDateString('es-PE')} - ${new Date(hasta.getTime() - 1).toLocaleDateString('es-PE')}`, { x: 40, y: resumen.y, size: 9, font: fontRegular, color: gris });
    resumen.y -= 28;
    resumen.page.drawRectangle({ x: 40, y: resumen.y - 112, width: 515, height: 112, color: claro, borderColor: borde, borderWidth: 1 });
    const indicadores = [
      [`Cotizaciones: ${filas.length}`, `Emitidas: ${confirmadas.length}`],
      [`Pendientes de emisión: ${pendientes.length}`, `Descartadas: ${canceladas.length}`],
      [`Total confirmado: ${formatMoney(totalConfirmado, dentista.moneda)}`, `Potencial pendiente: ${formatMoney(totalPotencial, dentista.moneda)}`],
      [`Promedio confirmado: ${formatMoney(promedio, dentista.moneda)}`, `Tasa de confirmacion: ${tasaConfirmacion.toFixed(1)}%`],
      [`Tratamientos presupuestados: ${totalTratamientos}`, `Descuentos otorgados: ${formatMoney(descuentos, dentista.moneda)}`],
    ];
    indicadores.forEach((fila, index) => {
      resumen.page.drawText(fila[0], { x: 58, y: resumen.y - 23 - index * 19, size: index === 2 ? 10 : 9, font: index === 2 ? fontBold : fontRegular, color: index === 2 ? azul : texto });
      resumen.page.drawText(fila[1], { x: 310, y: resumen.y - 23 - index * 19, size: index === 2 ? 10 : 9, font: index === 2 ? fontBold : fontRegular, color: index === 2 ? azul : texto });
    });
    resumen.y -= 145;
    resumen.page.drawText('Tratamientos mas solicitados', { x: 40, y: resumen.y, size: 12, font: fontBold, color: gris });
    resumen.y -= 22;
    if (topServicios.length === 0) {
      resumen.page.drawText('No hay tratamientos registrados en el periodo.', { x: 50, y: resumen.y, size: 9, font: fontRegular, color: texto });
    } else {
      topServicios.forEach(([nombre, cantidad], index) => {
        resumen.page.drawText(`${index + 1}. ${nombre.substring(0, 72)} (${cantidad})`, { x: 50, y: resumen.y - index * 17, size: 9, font: fontRegular, color: texto });
      });
    }
    resumen.y -= Math.max(topServicios.length, 1) * 17 + 30;
    resumen.page.drawText('El detalle completo de cotizaciones aparece en las paginas siguientes.', { x: 40, y: resumen.y, size: 8, font: fontRegular, color: gris });

    let detalle = nuevaPagina(true);
    const dibujarCabeceraTabla = () => {
      detalle.page.drawRectangle({ x: 40, y: detalle.y - 22, width: 515, height: 22, color: gris });
      detalle.page.drawText('Fecha', { x: 48, y: detalle.y - 15, size: 8, font: fontBold, color: rgb(1, 1, 1) });
      detalle.page.drawText('Paciente', { x: 105, y: detalle.y - 15, size: 8, font: fontBold, color: rgb(1, 1, 1) });
      detalle.page.drawText('Tratamientos', { x: 235, y: detalle.y - 15, size: 8, font: fontBold, color: rgb(1, 1, 1) });
      detalle.page.drawText('Estado', { x: 420, y: detalle.y - 15, size: 8, font: fontBold, color: rgb(1, 1, 1) });
      detalle.page.drawText('Total', { x: 500, y: detalle.y - 15, size: 8, font: fontBold, color: rgb(1, 1, 1) });
      detalle.y -= 22;
    };
    dibujarCabeceraTabla();

    for (const fila of filas) {
      if (detalle.y < 75) {
        detalle = nuevaPagina(true);
        dibujarCabeceraTabla();
      }
      const calculo = fila.calculo_costos || {};
      const paciente = 'paciente' in calculo ? String(calculo.paciente || 'Paciente general') : 'Paciente general';
      const tratamientos = (calculo.items || [])
        .map((item) => typeof item === 'object' && item !== null && 'nombre_servicio' in item ? String(item.nombre_servicio) : '')
        .filter(Boolean).join(', ');
      const linea = [
        new Date(fila.fecha_creacion).toLocaleDateString('es-PE'),
        paciente.substring(0, 20),
        tratamientos.substring(0, 31),
        etiquetaEstadoCotizacion(fila.estado),
        formatMoney(Number(calculo.total_neto || 0), dentista.moneda),
      ];
      detalle.page.drawLine({ start: { x: 40, y: detalle.y - 20 }, end: { x: 555, y: detalle.y - 20 }, thickness: 0.5, color: borde });
      detalle.page.drawText(linea[0], { x: 48, y: detalle.y - 14, size: 7, font: fontRegular, color: texto });
      detalle.page.drawText(linea[1], { x: 105, y: detalle.y - 14, size: 7, font: fontRegular, color: texto });
      detalle.page.drawText(linea[2], { x: 235, y: detalle.y - 14, size: 7, font: fontRegular, color: texto });
      detalle.page.drawText(linea[3], { x: 420, y: detalle.y - 14, size: 7, font: fontRegular, color: texto });
      detalle.page.drawText(linea[4], { x: 492, y: detalle.y - 14, size: 7, font: fontRegular, color: texto });
      detalle.y -= 22;
    }

    for (const item of paginas) {
      item.page.drawText(`Generado automaticamente por DentoBot - Pagina ${paginas.indexOf(item) + 1} de ${paginas.length}`, { x: 40, y: 35, size: 8, font: fontRegular, color: rgb(0.5, 0.5, 0.5) });
    }
    return await pdfDoc.save();
  }

  static async generarReporteMensualPDF(
    filas: ReporteMensualRow[],
    dentista: DentistaRow,
    desde: Date,
    hasta: Date,
  ): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const azul = rgb(0.08, 0.45, 0.82);
    const gris = rgb(0.2, 0.25, 0.3);
    const claro = rgb(0.95, 0.96, 0.98);
    const texto = rgb(0.15, 0.15, 0.15);

    const confirmadas = filas.filter((fila) => fila.estado === 'confirmado');
    const pendientes = filas.filter((fila) => fila.estado === 'pendiente' || fila.estado === 'corrigiendo');
    const canceladas = filas.filter((fila) => fila.estado === 'cancelado');
    const total = confirmadas.reduce((sum, fila) => sum + Number(fila.calculo_costos?.total_neto || 0), 0);
    const promedio = confirmadas.length ? total / confirmadas.length : 0;
    const servicios = new Map<string, number>();
    for (const fila of filas) {
      for (const item of fila.calculo_costos?.items || []) {
        if (typeof item === 'object' && item !== null && 'nombre_servicio' in item) {
          const nombre = String(item.nombre_servicio);
          servicios.set(nombre, (servicios.get(nombre) || 0) + 1);
        }
      }
    }
    const topServicios = [...servicios.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const mes = desde.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' });

    page.drawRectangle({ x: 40, y: height - 115, width: width - 80, height: 75, color: azul });
    page.drawText('REPORTE MENSUAL', { x: 58, y: height - 70, size: 18, font: fontBold, color: rgb(1, 1, 1) });
    page.drawText(dentista.clinica || 'Consultorio odontologico', { x: 58, y: height - 91, size: 10, font: fontRegular, color: rgb(0.9, 0.95, 1) });
    page.drawText(mes, { x: width - 150, y: height - 70, size: 10, font: fontRegular, color: rgb(1, 1, 1) });

    let y = height - 150;
    page.drawText(`Periodo: ${desde.toLocaleDateString('es-PE')} - ${new Date(hasta.getTime() - 1).toLocaleDateString('es-PE')}`, { x: 40, y, size: 9, font: fontRegular, color: gris });
    y -= 28;
    page.drawRectangle({ x: 40, y: y - 90, width: width - 80, height: 90, color: claro });
    page.drawText(`Cotizaciones: ${filas.length}`, { x: 58, y: y - 22, size: 11, font: fontBold, color: texto });
    page.drawText(`Emitidas: ${confirmadas.length}`, { x: 58, y: y - 42, size: 10, font: fontRegular, color: texto });
    page.drawText(`Pendientes de emisión: ${pendientes.length}`, { x: 250, y: y - 22, size: 10, font: fontRegular, color: texto });
    page.drawText(`Descartadas: ${canceladas.length}`, { x: 250, y: y - 42, size: 10, font: fontRegular, color: texto });
      page.drawText(`Total confirmado: ${formatMoney(total, dentista.moneda)}`, { x: 58, y: y - 70, size: 11, font: fontBold, color: azul });
      page.drawText(`Promedio confirmado: ${formatMoney(promedio, dentista.moneda)}`, { x: 250, y: y - 70, size: 10, font: fontRegular, color: texto });

    y -= 125;
    page.drawText('Tratamientos mas solicitados', { x: 40, y, size: 12, font: fontBold, color: gris });
    y -= 22;
    if (topServicios.length === 0) {
      page.drawText('No hay tratamientos registrados en el periodo.', { x: 40, y, size: 9, font: fontRegular, color: texto });
    } else {
      for (const [nombre, cantidad] of topServicios) {
        page.drawText(`• ${nombre.substring(0, 70)} (${cantidad})`, { x: 50, y, size: 9, font: fontRegular, color: texto });
        y -= 17;
      }
    }

    page.drawText('Generado automaticamente por DentoBot.', { x: 40, y: 40, size: 8, font: fontRegular, color: rgb(0.5, 0.5, 0.5) });
    return await pdfDoc.save();
  }

  /**
   * Implementación anterior conservada temporalmente para rollback interno.
   * No forma parte del flujo activo.
   */
  static async generarCotizacionPDFLegacy(
    cotizacion: CotizacionCalculadaDTO,
    dentista: DentistaRow
  ): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.create();
    const simbolo = currencySymbol(cotizacion.moneda || dentista.moneda);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const marginX = 40;
    const tableWidth = pageWidth - marginX * 2;

    // Paleta de colores: el encabezado conserva la identidad de marca; el
    // resumen financiero usa negro para no codificar significado con color.
    const colorPrimario = colorPrimarioPorPaleta(dentista.paleta_color);
    const colorSecundario = rgb(0.2, 0.25, 0.3); // Gris Oscuro
    const colorGrisClaro = rgb(0.95, 0.96, 0.98); // Fondo tablas
    const colorBorde = rgb(0.85, 0.88, 0.92);
    const colorTexto = rgb(0.15, 0.15, 0.15);
    const colorFinanciero = rgb(0, 0, 0);

    // Primero intenta el logo privado del dentista. Si Storage o el formato
    // fallan, se conserva el logo estándar y el PDF sigue siendo generable.
    let logoImage = await cargarLogoPersonalizado(pdfDoc, dentista.logo_storage_path);
    try {
      if (!logoImage && DENTOBOT_LOGO_BASE64) {
        const binStr = atob(DENTOBOT_LOGO_BASE64);
        const len = binStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binStr.charCodeAt(i);
        }
        logoImage = await pdfDoc.embedPng(bytes);
      }
    } catch (e) {
      console.log('[PDFService] Error procesando logo:', (e as Error).message);
    }

    const contacto = datosClinica(dentista);
    const paginas: PDFPage[] = [];
    const headerRowHeight = 24;
    const rowFontSize = 9;
    const descriptionX = marginX + 60;
    const descriptionWidth = 225;
    const quantityX = marginX + 340;
    const unitRightX = marginX + 430;
    const subtotalRightX = marginX + tableWidth - 5;
    const continuationTopY = pageHeight - 45;
    const tableBottomY = 80;

    const dibujarCabeceraTabla = (page: PDFPage, topY: number): number => {
      page.drawRectangle({
        x: marginX,
        y: topY - headerRowHeight,
        width: tableWidth,
        height: headerRowHeight,
        color: colorSecundario,
      });

      page.drawText('Pieza', { x: marginX + 10, y: topY - 16, size: rowFontSize, font: fontBold, color: rgb(1, 1, 1) });
      page.drawText('Tratamiento / Procedimiento', { x: descriptionX, y: topY - 16, size: rowFontSize, font: fontBold, color: rgb(1, 1, 1) });
      page.drawText('Cant.', { x: marginX + 330, y: topY - 16, size: rowFontSize, font: fontBold, color: rgb(1, 1, 1) });

      const unitHeader = `P. Unit (${simbolo})`;
      const subtotalHeader = `Subtotal (${simbolo})`;
      page.drawText(unitHeader, {
        x: unitRightX - fontBold.widthOfTextAtSize(unitHeader, rowFontSize),
        y: topY - 16,
        size: rowFontSize,
        font: fontBold,
        color: rgb(1, 1, 1),
      });
      page.drawText(subtotalHeader, {
        x: subtotalRightX - fontBold.widthOfTextAtSize(subtotalHeader, rowFontSize),
        y: topY - 16,
        size: rowFontSize,
        font: fontBold,
        color: rgb(1, 1, 1),
      });
      return topY - headerRowHeight;
    };

    const crearPaginaContinuacion = (): { page: PDFPage; y: number } => {
      const page = pdfDoc.addPage([pageWidth, pageHeight]);
      paginas.push(page);
      return { page, y: dibujarCabeceraTabla(page, continuationTopY) };
    };

    const dibujarFila = (
      page: PDFPage,
      item: CotizacionCalculadaDTO['items'][number],
      index: number,
      topY: number,
      lineasDescripcion: string[],
      itemRowHeight: number,
    ): void => {
      if (index % 2 === 0) {
        page.drawRectangle({ x: marginX, y: topY - itemRowHeight, width: tableWidth, height: itemRowHeight, color: rgb(0.98, 0.98, 0.99) });
      }
      page.drawLine({ start: { x: marginX, y: topY - itemRowHeight }, end: { x: marginX + tableWidth, y: topY - itemRowHeight }, thickness: 0.5, color: colorBorde });
      const piezaStr = item.pieza_dental ? `#${item.pieza_dental}` : '-';
      page.drawText(piezaStr, { x: marginX + 10, y: topY - 16, size: rowFontSize, font: fontRegular, color: colorTexto });
      lineasDescripcion.forEach((linea, lineaIndex) => page.drawText(linea, { x: descriptionX, y: topY - 16 - lineaIndex * 11, size: rowFontSize, font: fontRegular, color: colorTexto }));
      page.drawText(item.cantidad.toString(), { x: quantityX, y: topY - 16, size: rowFontSize, font: fontRegular, color: colorTexto });
      const unitText = item.precio_unitario_base.toFixed(2);
      page.drawText(unitText, { x: unitRightX - fontRegular.widthOfTextAtSize(unitText, rowFontSize), y: topY - 16, size: rowFontSize, font: fontRegular, color: colorTexto });
      const subtotalText = item.subtotal_bruto.toFixed(2);
      page.drawText(subtotalText, { x: subtotalRightX - fontBold.widthOfTextAtSize(subtotalText, rowFontSize), y: topY - 16, size: rowFontSize, font: fontBold, color: colorTexto });
    };

    const primeraPagina = pdfDoc.addPage([pageWidth, pageHeight]);
    paginas.push(primeraPagina);
    const width = pageWidth;
    const height = pageHeight;
    let y = height - 50;

    // 1. ENCABEZADO CORPORATIVO
    const contactoX = logoImage ? 128 : 55;
    const contactoMaxWidth = width - contactoX - 175;
    const lineasContacto: string[] = [];
    if (contacto.direccion) {
      lineasContacto.push(...dividirTextoPorAncho(`Dirección: ${contacto.direccion}`, fontRegular, 7, contactoMaxWidth));
    }
    if (contacto.telefono) lineasContacto.push(`Celular: ${contacto.telefono}`);

    const headerHeight = Math.max(88, 66 + Math.max(0, lineasContacto.length - 1) * 11);
    const headerTop = y + 10;
    const headerBottom = headerTop - headerHeight;
    const headerCenterY = (headerTop + headerBottom) / 2;
    primeraPagina.drawRectangle({
      x: marginX,
      y: headerBottom,
      width: tableWidth,
      height: headerHeight,
      color: colorPrimario,
    });

    if (logoImage) {
      const logoBoxX = 50;
      // El área del logo acompaña visualmente al bloque de identidad y no
      // depende de que el archivo sea cuadrado o rectangular. La imagen se
      // ajusta dentro del área conservando siempre su proporción original.
      const logoBoxSize = Math.min(64, headerHeight - 22);
      const logoBoxY = headerCenterY - logoBoxSize / 2;
      const logoScale = Math.min(logoBoxSize / logoImage.width, logoBoxSize / logoImage.height);
      const logoWidth = logoImage.width * logoScale;
      const logoHeight = logoImage.height * logoScale;
      primeraPagina.drawImage(logoImage, {
        x: logoBoxX + (logoBoxSize - logoWidth) / 2,
        y: logoBoxY + (logoBoxSize - logoHeight) / 2,
        width: logoWidth,
        height: logoHeight,
      });
    }

    primeraPagina.drawText('PRESUPUESTO ODONTOLÓGICO', {
      x: contactoX,
      y: headerTop - 25,
      size: logoImage ? 15 : 16,
      font: fontBold,
      color: rgb(1, 1, 1),
    });
    primeraPagina.drawText(dentista.clinica || 'Centro Odontológico Especializado', {
      x: contactoX,
      y: headerTop - 43,
      size: 10,
      font: fontRegular,
      color: rgb(0.9, 0.95, 1),
    });

    lineasContacto.forEach((linea, index) => {
      primeraPagina.drawText(linea, {
        x: contactoX,
        y: headerTop - 59 - index * 11,
        size: 7,
        font: fontRegular,
        color: rgb(0.9, 0.95, 1),
      });
    });

    primeraPagina.drawText(`Fecha: ${fechaLima(new Date())}`, {
      x: width - 160,
      y: headerTop - 32,
      size: 9,
      font: fontRegular,
      color: rgb(1, 1, 1),
    });

    y = headerBottom - 25;

    // 2. DATOS DEL PROFESIONAL Y PACIENTE
    primeraPagina.drawRectangle({
      x: marginX,
      y: y - 50,
      width: tableWidth,
      height: 50,
      color: colorGrisClaro,
      borderColor: colorBorde,
      borderWidth: 1,
    });
    primeraPagina.drawText(`Doctor(a): ${dentista.nombre}`, {
      x: marginX + 15,
      y: y - 20,
      size: 10,
      font: fontBold,
      color: colorSecundario,
    });
    primeraPagina.drawText(`Paciente: ${cotizacion.paciente}`, {
      x: marginX + 15,
      y: y - 38,
      size: 11,
      font: fontBold,
      color: colorTexto,
    });
    y -= 75;
    y = dibujarCabeceraTabla(primeraPagina, y);

    // 3. FILAS DE TRATAMIENTOS
    for (const [index, item] of cotizacion.items.entries()) {
      const lineasDescripcion = dividirTextoPorAncho(item.nombre_servicio, fontRegular, rowFontSize, descriptionWidth);
      const itemRowHeight = Math.max(24, 10 + lineasDescripcion.length * 11);

      if (y - itemRowHeight < tableBottomY) {
        const nuevaPagina = crearPaginaContinuacion();
        y = nuevaPagina.y;
        dibujarFila(nuevaPagina.page, item, index, y, lineasDescripcion, itemRowHeight);
        y -= itemRowHeight;
        continue;
      }

      dibujarFila(paginas[paginas.length - 1], item, index, y, lineasDescripcion, itemRowHeight);
      y -= itemRowHeight;
    }

    // 4. CAJA FINANCIERA
    const summaryRows = [
      { label: 'Subtotal:', value: formatMoney(cotizacion.subtotal_bruto, cotizacion.moneda), bold: false },
      ...(cotizacion.descuento_porcentaje > 0
        ? [{ label: `Descuento (${cotizacion.descuento_porcentaje}%):`, value: `- ${formatMoney(cotizacion.monto_descuento, cotizacion.moneda)}`, bold: false }]
        : []),
      { label: 'TOTAL NETO:', value: formatMoney(cotizacion.total_neto, cotizacion.moneda), bold: true },
    ];
    const summaryWidth = 220;
    const summaryHeight = 18 + summaryRows.length * 18;
    if (y - summaryHeight - 20 < tableBottomY) {
      const nuevaPagina = crearPaginaContinuacion();
      y = nuevaPagina.y;
    }
    y -= 15;
    const summaryX = width - marginX - summaryWidth;
    const summaryTop = y;
    const summaryRightX = summaryX + summaryWidth - 15;
    paginas[paginas.length - 1].drawRectangle({
      x: summaryX,
      y: summaryTop - summaryHeight,
      width: summaryWidth,
      height: summaryHeight,
      color: colorGrisClaro,
      borderColor: colorBorde,
      borderWidth: 1,
    });
    summaryRows.forEach((row, index) => {
      const rowY = summaryTop - 18 - index * 18;
      if (row.bold && index > 0) {
        paginas[paginas.length - 1].drawLine({
          start: { x: summaryX + 15, y: rowY + 9 },
          end: { x: summaryRightX, y: rowY + 9 },
          thickness: 0.7,
          color: colorBorde,
        });
      }
      const font = row.bold ? fontBold : fontRegular;
      paginas[paginas.length - 1].drawText(row.label, { x: summaryX + 15, y: rowY, size: rowFontSize, font, color: colorFinanciero });
      paginas[paginas.length - 1].drawText(row.value, {
        x: summaryRightX - font.widthOfTextAtSize(row.value, rowFontSize),
        y: rowY,
        size: rowFontSize,
        font,
        color: colorFinanciero,
      });
    });

    // 5. PIE DE PÁGINA
    paginas.forEach((page, index) => {
      page.drawText(`Presupuesto válido por 15 días calendario. Generado automáticamente por DentoBot - Página ${index + 1} de ${paginas.length}`, {
        x: marginX,
        y: 40,
        size: 8,
        font: fontRegular,
        color: rgb(0.5, 0.5, 0.5),
      });
    });

    return await pdfDoc.save();
  }

  /**
   * Genera la cotización individual con el diseño Editorial Premium · Aire.
   * El renderer recibe el cálculo ya resuelto: este servicio no modifica
   * precios, descuentos ni datos clínicos.
   */
  static async generarCotizacionPDF(
    cotizacion: CotizacionCalculadaDTO,
    dentista: DentistaRow,
  ): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.create();
    pdfDoc.registerFontkit(fontkit);

    const fontRegular = await pdfDoc.embedFont(bytesDesdeBase64(INTER_REGULAR_BASE64), { subset: true });
    const fontBold = await pdfDoc.embedFont(bytesDesdeBase64(INTER_SEMIBOLD_BASE64), { subset: true });

    let logoImage = await cargarLogoPersonalizado(pdfDoc, dentista.logo_storage_path);
    try {
      if (!logoImage && DENTOBOT_LOGO_BASE64) {
        const binStr = atob(DENTOBOT_LOGO_BASE64);
        const bytes = Uint8Array.from(binStr, (caracter) => caracter.charCodeAt(0));
        logoImage = await pdfDoc.embedPng(bytes);
      }
    } catch (error) {
      console.warn(JSON.stringify({
        level: 'warn',
        event: 'default_logo_embed_failed',
        error: error instanceof Error ? error.message : String(error),
      }));
    }

    const simbolo = currencySymbol(cotizacion.moneda || dentista.moneda);
    return await renderizarEditorialAiry(
      pdfDoc,
      cotizacion,
      dentista,
      logoImage,
      fontRegular,
      fontBold,
      simbolo,
    );
  }
}
