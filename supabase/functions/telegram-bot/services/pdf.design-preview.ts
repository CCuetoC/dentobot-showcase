import {
  Color,
  PDFDocument,
  PDFImage,
  PDFPage,
  PDFFont,
  StandardFonts,
  rgb,
} from 'pdf-lib';
import fontkit from 'https://esm.sh/@pdf-lib/fontkit@1.1.1?target=denonext';
import { CotizacionCalculadaDTO } from '../types/clinical.types.ts';
import { DentistaRow } from '../types/database.types.ts';
import { DENTOBOT_LOGO_BASE64 } from '../assets/logo.ts';
import { currencySymbol, formatMoney } from '../utils/currency.ts';

export type PDFDesignVariant =
  | 'clinico-contemporaneo'
  | 'editorial-premium'
  | 'corporativo-compacto'
  | 'editorial-premium-v2-equilibrado'
  | 'editorial-premium-v2-aire'
  | 'editorial-premium-v2-impacto';

export interface PDFDesignPreviewOptions {
  logoBytes?: Uint8Array;
}

type RGBTuple = readonly [number, number, number];

type EditorialAiryPaletteKey = NonNullable<DentistaRow['paleta_color']>;

interface EditorialAiryPalette {
  dark: RGBTuple;
  primary: RGBTuple;
  soft: RGBTuple;
}

interface StyleConfig {
  useInter: boolean;
  headerKind: 'clinical' | 'editorial' | 'compact';
  patientKind: 'card' | 'editorial';
  summaryKind: 'card' | 'editorial' | 'compact';
  editorialMode: 'base' | 'balanced' | 'airy' | 'impact';
  rowFontSize: number;
  rowLineHeight: number;
  rowPadding: number;
  headerRowHeight: number;
  tableRadius: number;
  summaryWidth: number;
}

type EditorialAiryLineRole =
  | 'brand-accent'
  | 'section-boundary'
  | 'table-internal'
  | 'summary-internal'
  | 'page-chrome'
  | 'none';

interface EditorialAiryLineGeometry {
  role: EditorialAiryLineRole;
  y: number;
  startX: number;
  endX: number;
}

interface EditorialAirySectionGeometry {
  topY: number;
  contentTopY: number;
  contentBottomY: number;
  bottomLineY: number | null;
  nextSectionY: number;
  lineRole: EditorialAiryLineRole;
  lines: EditorialAiryLineGeometry[];
  pageIndex: number;
}

interface EditorialAiryTableGeometry extends EditorialAirySectionGeometry {
  cursorY: number;
}

interface EditorialAiryRowGeometry extends EditorialAirySectionGeometry {
  rowHeight: number;
}

interface EditorialAiryTextGeometry {
  topY: number;
  bottomY: number;
  height: number;
  lineCount: number;
  lineHeight: number;
}

interface EditorialAirySummaryMetrics {
  height: number;
  firstRowY: number;
  totalRowY: number;
  totalText: EditorialAiryTextGeometry;
  middleLineY: number;
}

interface EditorialAiryDocumentGeometry {
  header: EditorialAirySectionGeometry;
  patient: EditorialAirySectionGeometry;
  tablePages: EditorialAiryTableGeometry[];
  summary: EditorialAirySectionGeometry;
  footerPages: EditorialAirySectionGeometry[];
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 40;
const TABLE_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const CONTENT_RIGHT_PADDING = 15;
const CONTENT_RIGHT_X = MARGIN_X + TABLE_WIDTH - CONTENT_RIGHT_PADDING;
const TABLE_BOTTOM_Y = 80;
const CONTINUATION_TOP_Y = PAGE_HEIGHT - 45;

const TEAL_DARK: RGBTuple = [0.04, 0.31, 0.34];
const TEAL: RGBTuple = [0.06, 0.46, 0.43];
const TEAL_LIGHT: RGBTuple = [0.28, 0.68, 0.64];
const NAVY: RGBTuple = [0.12, 0.19, 0.25];
const TEXT: RGBTuple = [0.12, 0.14, 0.17];
const MUTED: RGBTuple = [0.38, 0.43, 0.47];
const SURFACE: RGBTuple = [0.96, 0.97, 0.98];
const SURFACE_ALT: RGBTuple = [0.985, 0.99, 0.99];
const BORDER: RGBTuple = [0.84, 0.88, 0.88];
const WHITE: RGBTuple = [1, 1, 1];

// Las muestras Aire usan las mismas cuatro paletas configurables del sistema.
// Los tonos oscuros y suaves solo establecen jerarquía y contraste; los
// importes del resumen financiero continúan siendo siempre negros.
const EDITORIAL_AIRY_PALETTES: Record<EditorialAiryPaletteKey, EditorialAiryPalette> = {
  'verde-esmeralda': {
    dark: [0.04, 0.31, 0.34],
    primary: [0.06, 0.46, 0.43],
    soft: [0.91, 0.96, 0.95],
  },
  'azul-profesional': {
    dark: [0.03, 0.22, 0.52],
    primary: [0.05, 0.43, 0.99],
    soft: [0.91, 0.95, 1],
  },
  'azul-marino': {
    dark: [0.03, 0.12, 0.22],
    primary: [0.07, 0.21, 0.36],
    soft: [0.91, 0.94, 0.97],
  },
  terracota: {
    dark: [0.42, 0.17, 0.1],
    primary: [0.78, 0.36, 0.23],
    soft: [0.99, 0.94, 0.91],
  },
};

function obtenerPaletaEditorialAiry(paleta?: DentistaRow['paleta_color']): EditorialAiryPalette {
  return EDITORIAL_AIRY_PALETTES[paleta ?? 'verde-esmeralda'];
}

// Escala y ritmo vertical común del modelo Editorial Premium · Aire (puntos PDF).
// Los valores de aire se expresan en una cuadrícula de 4 pt; los tamaños de
// fuente, interlineados, bandas y dimensiones del logo son métricas separadas.
const EDITORIAL_AIRY_SCALE = {
  hairline: 4,
  internal: 8,
  content: 12,
  standard: 16,
  section: 20,
  block: 24,
} as const;

const EDITORIAL_AIRY_SPACING = {
  headerToPatientStart: EDITORIAL_AIRY_SCALE.internal,
  patientLabelOffset: EDITORIAL_AIRY_SCALE.standard,
  patientLabelToName: EDITORIAL_AIRY_SCALE.internal,
  patientNameToRule: EDITORIAL_AIRY_SCALE.standard,
  patientRuleToTable: EDITORIAL_AIRY_SCALE.standard,
  rowTopPadding: EDITORIAL_AIRY_SCALE.content,
  rowBottomPadding: EDITORIAL_AIRY_SCALE.content,
  summarySectionGap: EDITORIAL_AIRY_SCALE.section,
  summaryTopPadding: EDITORIAL_AIRY_SCALE.standard,
  summaryRowHeight: EDITORIAL_AIRY_SCALE.section,
  summaryTotalOffset: EDITORIAL_AIRY_SCALE.hairline,
  summaryDividerOffset: EDITORIAL_AIRY_SCALE.internal,
  summaryBottomPadding: EDITORIAL_AIRY_SCALE.internal,
} as const;

// Dimensiones del componente Aire. No representan "aire" y por eso viven
// separadas de EDITORIAL_AIRY_SPACING: bandas, marcos, tipografía y grosores
// no deben reutilizarse como separación entre secciones.
const EDITORIAL_AIRY_METRICS = {
  pageTopOffset: 36,
  brandBandOffset: 7,
  brandBandHeight: 4,
  headerDividerOffset: 108,
  headerDividerThickness: 1,
  logoXOffset: 4,
  logoYOffset: 94,
  logoSize: 78,
  logoInset: 3,
  contentX: MARGIN_X + 92,
  contactMaxWidth: 280,
  patientColumnX: MARGIN_X + 265,
  patientColumnWidth: 220,
  patientDividerThickness: 1,
  titleOffset: 27,
  titleSize: 17,
  clinicOffset: 47,
  clinicSize: 10.5,
  contactOffset: 68,
  contactLineHeight: 12,
  contactSize: 7.5,
  dateOffset: 27,
  dateSize: 8,
  patientLabelSize: 7.5,
  patientNameSize: 10,
  patientLineHeight: 12,
  tableHeaderHeight: 29,
  tableHeaderBaselineOffset: 3,
  tableDescriptionX: MARGIN_X + 70,
  tableDescriptionWidth: 225,
  tableQuantityHeaderX: MARGIN_X + 332,
  tableQuantityX: MARGIN_X + 342,
  tableUnitRightX: MARGIN_X + 430,
  tableCellInset: 12,
  rowFontSize: 9.2,
  rowLineHeight: 12,
  summaryWidth: 238,
  summaryTextSize: 9.2,
  summaryLabelInset: 15,
  summaryTopThickness: 1.3,
  summaryInternalThickness: 0.7,
  summaryBottomThickness: 0.8,
  continuationBandY: PAGE_HEIGHT - 31,
  continuationBandHeight: 4,
  continuationTitleY: PAGE_HEIGHT - 24,
  continuationTitleSize: 7.5,
  footerY: 40,
  footerSize: 8,
} as const;

const STYLES: Record<PDFDesignVariant, StyleConfig> = {
  'clinico-contemporaneo': {
    useInter: true,
    headerKind: 'clinical',
    patientKind: 'card',
    summaryKind: 'card',
    editorialMode: 'base',
    rowFontSize: 9.2,
    rowLineHeight: 11.5,
    rowPadding: 11,
    headerRowHeight: 27,
    tableRadius: 9,
    summaryWidth: 232,
  },
  'editorial-premium': {
    useInter: true,
    headerKind: 'editorial',
    patientKind: 'editorial',
    summaryKind: 'editorial',
    editorialMode: 'base',
    rowFontSize: 9.2,
    rowLineHeight: 12,
    rowPadding: 13,
    headerRowHeight: 29,
    tableRadius: 0,
    summaryWidth: 238,
  },
  'corporativo-compacto': {
    useInter: false,
    headerKind: 'compact',
    patientKind: 'card',
    summaryKind: 'compact',
    editorialMode: 'base',
    rowFontSize: 8.8,
    rowLineHeight: 10.5,
    rowPadding: 9,
    headerRowHeight: 24,
    tableRadius: 7,
    summaryWidth: 220,
  },
  'editorial-premium-v2-equilibrado': {
    useInter: true,
    headerKind: 'editorial',
    patientKind: 'card',
    summaryKind: 'editorial',
    editorialMode: 'balanced',
    rowFontSize: 9.2,
    rowLineHeight: 11.8,
    rowPadding: 11,
    headerRowHeight: 29,
    tableRadius: 0,
    summaryWidth: 238,
  },
  'editorial-premium-v2-aire': {
    useInter: true,
    headerKind: 'editorial',
    patientKind: 'editorial',
    summaryKind: 'editorial',
    editorialMode: 'airy',
    rowFontSize: 9.2,
    rowLineHeight: 12,
    rowPadding: EDITORIAL_AIRY_SPACING.rowTopPadding,
    headerRowHeight: 29,
    tableRadius: 0,
    summaryWidth: 238,
  },
  'editorial-premium-v2-impacto': {
    useInter: true,
    headerKind: 'editorial',
    patientKind: 'card',
    summaryKind: 'editorial',
    editorialMode: 'impact',
    rowFontSize: 9.2,
    rowLineHeight: 11.8,
    rowPadding: 11,
    headerRowHeight: 29,
    tableRadius: 0,
    summaryWidth: 248,
  },
};

function color(tuple: RGBTuple): Color {
  return rgb(tuple[0], tuple[1], tuple[2]);
}

function interpolate(a: RGBTuple, b: RGBTuple, t: number): Color {
  return rgb(
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  );
}

function roundRectPath(x: number, y: number, width: number, height: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const k = 0.5522848;
  return [
    `M ${x + r} ${y}`,
    `L ${x + width - r} ${y}`,
    `C ${x + width - r + k * r} ${y} ${x + width} ${y + r - k * r} ${x + width} ${y + r}`,
    `L ${x + width} ${y + height - r}`,
    `C ${x + width} ${y + height - r + k * r} ${x + width - r + k * r} ${y + height} ${x + width - r} ${y + height}`,
    `L ${x + r} ${y + height}`,
    `C ${x + r - k * r} ${y + height} ${x} ${y + height - r + k * r} ${x} ${y + height - r}`,
    `L ${x} ${y + r}`,
    `C ${x} ${y + r - k * r} ${x + r - k * r} ${y} ${x + r} ${y}`,
    'Z',
  ].join(' ');
}

function drawRoundedRect(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  options: { color?: Color; borderColor?: Color; borderWidth?: number },
): void {
  page.drawSvgPath(roundRectPath(x, y, width, height, radius), options);
}

function drawGradientBand(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  height: number,
  from: RGBTuple,
  to: RGBTuple,
  steps = 18,
): void {
  const bandHeight = height / steps;
  for (let index = 0; index < steps; index += 1) {
    const t = index / Math.max(1, steps - 1);
    page.drawRectangle({
      x,
      y: y + height - bandHeight * (index + 1),
      width,
      height: bandHeight + 0.2,
      color: interpolate(from, to, t),
    });
  }
}

function dividirTextoPorAncho(texto: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let lineaActual = '';

  for (const palabra of palabras) {
    const candidata = lineaActual ? `${lineaActual} ${palabra}` : palabra;
    if (font.widthOfTextAtSize(candidata, size) <= maxWidth || !lineaActual) {
      lineaActual = candidata;
      continue;
    }
    lineas.push(lineaActual);
    lineaActual = palabra;
  }

  if (lineaActual) lineas.push(lineaActual);
  return lineas;
}

function medirTextoAiry(
  font: PDFFont,
  size: number,
  firstBaselineY: number,
  lineCount: number,
  lineHeight: number,
): EditorialAiryTextGeometry {
  const ascent = font.heightAtSize(size);
  const fullHeight = font.heightAtSize(size, { descender: true });
  const descent = Math.max(0, fullHeight - ascent);
  const lastBaselineY = firstBaselineY - Math.max(0, lineCount - 1) * lineHeight;
  const topY = firstBaselineY + ascent;
  const bottomY = lastBaselineY - descent;
  return {
    topY,
    bottomY,
    height: topY - bottomY,
    lineCount,
    lineHeight,
  };
}

function dibujarLineaAiry(page: PDFPage, line: EditorialAiryLineGeometry, thickness: number, strokeColor: Color): void {
  page.drawLine({
    start: { x: line.startX, y: line.y },
    end: { x: line.endX, y: line.y },
    thickness,
    color: strokeColor,
  });
}

function crearLineaAiry(
  role: EditorialAiryLineRole,
  y: number,
  startX = MARGIN_X,
  endX = MARGIN_X + TABLE_WIDTH,
): EditorialAiryLineGeometry {
  return { role, y, startX, endX };
}

function validarSeccionAiry(section: EditorialAirySectionGeometry, label: string): void {
  const epsilon = 0.001;
  if (section.contentTopY > section.topY + epsilon) {
    throw new Error(`AIRY_GEOMETRY_INVALID: ${label} contentTopY supera topY`);
  }
  if (section.contentBottomY > section.contentTopY + epsilon) {
    throw new Error(`AIRY_GEOMETRY_INVALID: ${label} contenido invertido`);
  }
  if (section.bottomLineY !== null && section.contentBottomY < section.bottomLineY - epsilon) {
    throw new Error(`AIRY_GEOMETRY_INVALID: ${label} contenido invade su línea inferior`);
  }
  const referenceY = section.bottomLineY ?? section.contentBottomY;
  if (section.nextSectionY > referenceY + epsilon) {
    throw new Error(`AIRY_GEOMETRY_INVALID: ${label} nextSectionY está por encima del límite`);
  }
  const lineKeys = new Set<string>();
  for (const line of section.lines) {
    const key = `${line.role}:${line.y.toFixed(3)}:${line.startX.toFixed(3)}:${line.endX.toFixed(3)}`;
    if (lineKeys.has(key)) {
      throw new Error(`AIRY_GEOMETRY_INVALID: línea duplicada en ${label}`);
    }
    lineKeys.add(key);
  }
}

function validarOrdenAiry(
  upper: EditorialAirySectionGeometry,
  lower: EditorialAirySectionGeometry,
  label: string,
): void {
  if (upper.pageIndex > lower.pageIndex) {
    throw new Error(`AIRY_GEOMETRY_INVALID: orden vertical incorrecto entre ${label}`);
  }
  if (upper.pageIndex === lower.pageIndex && Math.abs(upper.nextSectionY - lower.topY) > 0.001) {
    throw new Error(`AIRY_GEOMETRY_INVALID: continuidad rota entre ${label}`);
  }
}

function validarTokensEspaciadoAiry(): void {
  const base = EDITORIAL_AIRY_SCALE.hairline;
  const invalid = Object.entries(EDITORIAL_AIRY_SPACING).find(([, value]) =>
    !Number.isInteger(value) || value < 0 || value % base !== 0
  );
  if (invalid) {
    throw new Error(`AIRY_GEOMETRY_INVALID: token de espaciado fuera de la cuadrícula (${invalid[0]})`);
  }
}

function formatearCelular(valor: string | null | undefined): string | null {
  const original = valor?.trim();
  if (!original) return null;
  const digitos = original.replace(/\D/g, '');
  const local = digitos.length === 11 && digitos.startsWith('51') ? digitos.slice(2) : digitos;
  if (local.length === 9) return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  return original.replace(/^\+?51[\s-]*/u, '').trim() || original;
}

function datosContacto(dentista: DentistaRow): { direccion: string | null; telefono: string | null } {
  const partes = [dentista.direccion, dentista.distrito, dentista.ciudad]
    .filter((valor): valor is string => Boolean(valor?.trim()))
    .map((valor) => valor.trim());
  return {
    direccion: partes.length ? [...new Set(partes)].join(', ') : null,
    telefono: formatearCelular(dentista.telefono_display || dentista.telefono),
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

async function cargarLogo(pdfDoc: PDFDocument, logoBytes?: Uint8Array): Promise<PDFImage> {
  if (logoBytes) return await pdfDoc.embedPng(logoBytes);
  const binStr = atob(DENTOBOT_LOGO_BASE64);
  const bytes = new Uint8Array(binStr.length);
  for (let index = 0; index < binStr.length; index += 1) bytes[index] = binStr.charCodeAt(index);
  return await pdfDoc.embedPng(bytes);
}

function dibujarLogo(
  page: PDFPage,
  image: PDFImage,
  x: number,
  y: number,
  boxWidth: number,
  boxHeight: number,
  fit: 'contain' | 'cover' = 'contain',
): void {
  const scale = fit === 'cover'
    ? Math.max(boxWidth / image.width, boxHeight / image.height)
    : Math.min(boxWidth / image.width, boxHeight / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  const imageX = x + (boxWidth - width) / 2;
  const imageY = y + (boxHeight - height) / 2;
  page.drawImage(image, {
    x: imageX,
    y: imageY,
    width,
    height,
  });
  if (fit === 'cover') {
    const background = color(WHITE);
    const cropInset = 1.5;
    if (imageX < x) page.drawRectangle({ x: imageX, y: y - cropInset, width: x - imageX + cropInset, height: boxHeight + cropInset * 2, color: background });
    if (imageX + width > x + boxWidth) page.drawRectangle({ x: x + boxWidth - cropInset, y: y - cropInset, width: imageX + width - (x + boxWidth) + cropInset, height: boxHeight + cropInset * 2, color: background });
    if (imageY < y) page.drawRectangle({ x: x - cropInset, y: imageY, width: boxWidth + cropInset * 2, height: y - imageY + cropInset, color: background });
    if (imageY + height > y + boxHeight) page.drawRectangle({ x: x - cropInset, y: y + boxHeight - cropInset, width: boxWidth + cropInset * 2, height: imageY + height - (y + boxHeight) + cropInset, color: background });
  }
}

function textoContacto(font: PDFFont, contacto: ReturnType<typeof datosContacto>, maxWidth: number): string[] {
  const lineas: string[] = [];
  if (contacto.direccion) lineas.push(...dividirTextoPorAncho(`Dirección: ${contacto.direccion}`, font, 7.5, maxWidth));
  if (contacto.telefono) lineas.push(`Celular: ${contacto.telefono}`);
  return lineas;
}

function nombreDoctorSinTratamiento(nombre: string): string {
  return nombre.replace(/^(?:dr|dra|doctor|doctora)\.?\s+/iu, '').trim() || nombre;
}

function dibujarCabecera(
  page: PDFPage,
  dentista: DentistaRow,
  logo: PDFImage,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  variant: PDFDesignVariant,
): number {
  const style = STYLES[variant];
  const contacto = datosContacto(dentista);
  const lineas = textoContacto(fontRegular, contacto, 280);
  const title = 'PRESUPUESTO ODONTOLÓGICO';
  const clinic = dentista.clinica || 'Centro Odontológico Especializado';

  if (style.headerKind === 'clinical') {
    const top = PAGE_HEIGHT - 34;
    const height = 130;
    const bottom = top - height;
    drawRoundedRect(page, MARGIN_X, bottom, TABLE_WIDTH, height, 16, {
      color: color([0.985, 0.995, 0.995]),
      borderColor: color(BORDER),
      borderWidth: 1,
    });
    drawGradientBand(page, MARGIN_X, top - 9, TABLE_WIDTH, 9, TEAL_LIGHT, TEAL_DARK);
    drawRoundedRect(page, MARGIN_X + 18, bottom + 22, 84, 84, 14, {
      color: color(WHITE),
      borderColor: color([0.82, 0.9, 0.89]),
      borderWidth: 1,
    });
    dibujarLogo(page, logo, MARGIN_X + 25, bottom + 29, 70, 70);
    page.drawText(title, { x: MARGIN_X + 122, y: top - 34, size: 17, font: fontBold, color: color(TEAL_DARK) });
    page.drawText(clinic, { x: MARGIN_X + 122, y: top - 54, size: 10.5, font: fontRegular, color: color(MUTED) });
    lineas.forEach((linea, index) => page.drawText(linea, {
      x: MARGIN_X + 122,
      y: top - 76 - index * 12,
      size: 7.5,
      font: fontRegular,
      color: color(TEXT),
    }));
    drawRoundedRect(page, PAGE_WIDTH - MARGIN_X - 104, top - 43, 86, 24, 12, {
      color: color([0.91, 0.97, 0.96]),
    });
    page.drawText(`Fecha ${fechaLima(new Date())}`, {
      x: PAGE_WIDTH - MARGIN_X - 96,
      y: top - 34,
      size: 7,
      font: fontBold,
      color: color(TEAL_DARK),
    });
    return bottom - 22;
  }

  if (style.headerKind === 'editorial') {
    if (style.editorialMode !== 'base') {
      const top = PAGE_HEIGHT - 36;
      const mode = style.editorialMode;
      const logoSize = mode === 'impact' ? 82 : mode === 'balanced' ? 76 : 78;
      const logoX = mode === 'impact' ? MARGIN_X + 12 : MARGIN_X + 4;
      const logoFrameWidth = logoSize;
      const logoFrameHeight = logoSize;
      const logoY = top - (mode === 'impact' ? 102 : 94);
      const baseContentX = mode === 'impact' ? MARGIN_X + 112 : mode === 'balanced' ? MARGIN_X + 102 : MARGIN_X + 92;
      const contentX = baseContentX;
      const dividerY = top - 110;

      if (mode === 'impact') {
        drawRoundedRect(page, MARGIN_X, top - 122, TABLE_WIDTH, 112, 12, {
          color: color([0.975, 0.99, 0.985]),
          borderColor: color(BORDER),
          borderWidth: 1,
        });
        page.drawRectangle({ x: MARGIN_X, y: top - 122, width: 5, height: 112, color: color(TEAL) });
      }
      page.drawRectangle({ x: MARGIN_X, y: top - 7, width: TABLE_WIDTH, height: 7, color: color(TEAL) });
      // El logo nunca se recorta para llenar el marco: su proporción original
      // debe conservarse también cuando el archivo de origen es rectangular.
      dibujarLogo(page, logo, logoX + 3, logoY + 3, logoFrameWidth - 6, logoFrameHeight - 6, 'contain');
      page.drawText(title, { x: contentX, y: top - 27, size: mode === 'impact' ? 16.5 : 17, font: fontBold, color: color(TEXT) });
      page.drawText(clinic, { x: contentX, y: top - 47, size: 10.5, font: fontRegular, color: color(MUTED) });
      lineas.forEach((linea, index) => page.drawText(linea, {
        x: contentX,
        y: top - 68 - index * 12,
        size: 7.5,
        font: fontRegular,
        color: color(TEXT),
      }));
      const dateText = `Fecha: ${fechaLima(new Date())}`;
      page.drawText(dateText, {
        x: CONTENT_RIGHT_X - fontRegular.widthOfTextAtSize(dateText, 8),
        y: top - 27,
        size: 8,
        font: fontRegular,
        color: color(MUTED),
      });
      page.drawLine({
        start: { x: MARGIN_X, y: dividerY },
        end: { x: MARGIN_X + TABLE_WIDTH, y: dividerY },
        thickness: mode === 'impact' ? 1.2 : 1,
        color: color(mode === 'impact' ? TEAL_LIGHT : BORDER),
      });
      return dividerY - 18;
    }

    const top = PAGE_HEIGHT - 36;
    page.drawRectangle({ x: MARGIN_X, y: top - 7, width: TABLE_WIDTH, height: 7, color: color(TEAL) });
    dibujarLogo(page, logo, MARGIN_X + 2, top - 88, 64, 64);
    page.drawText(title, { x: MARGIN_X + 86, y: top - 27, size: 17, font: fontBold, color: color(TEXT) });
    page.drawText(clinic, { x: MARGIN_X + 86, y: top - 47, size: 10.5, font: fontRegular, color: color(MUTED) });
    lineas.forEach((linea, index) => page.drawText(linea, {
      x: MARGIN_X + 86,
      y: top - 68 - index * 12,
      size: 7.5,
      font: fontRegular,
      color: color(TEXT),
    }));
    const dateText = `Fecha: ${fechaLima(new Date())}`;
    page.drawText(dateText, {
      x: CONTENT_RIGHT_X - fontRegular.widthOfTextAtSize(dateText, 8),
      y: top - 27,
      size: 8,
      font: fontRegular,
      color: color(MUTED),
    });
    page.drawLine({
      start: { x: MARGIN_X, y: top - 108 },
      end: { x: MARGIN_X + TABLE_WIDTH, y: top - 108 },
      thickness: 1,
      color: color(BORDER),
    });
    return top - 130;
  }

  const top = PAGE_HEIGHT - 34;
  const height = 104;
  const bottom = top - height;
  // Use a direct filled rectangle for the compact header so the solid teal
  // background remains reliable across PDF viewers. The logo plate keeps the
  // selective rounded treatment requested for this variant.
  page.drawRectangle({ x: MARGIN_X, y: bottom, width: TABLE_WIDTH, height, color: color(TEAL) });
  drawGradientBand(page, MARGIN_X, top - 5, TABLE_WIDTH, 5, TEAL_LIGHT, TEAL_DARK, 10);
  drawRoundedRect(page, MARGIN_X + 16, bottom + 18, 68, 68, 10, { color: color(WHITE) });
  dibujarLogo(page, logo, MARGIN_X + 21, bottom + 23, 58, 58);
  page.drawText(title, { x: MARGIN_X + 101, y: top - 30, size: 15, font: fontBold, color: color(WHITE) });
  page.drawText(clinic, { x: MARGIN_X + 101, y: top - 49, size: 9.5, font: fontRegular, color: color([0.9, 0.95, 0.95]) });
  lineas.forEach((linea, index) => page.drawText(linea, {
    x: MARGIN_X + 101,
    y: top - 69 - index * 11,
    size: 7,
    font: fontRegular,
    color: color([0.9, 0.95, 0.95]),
  }));
  const dateText = `Fecha: ${fechaLima(new Date())}`;
  page.drawText(dateText, {
    x: CONTENT_RIGHT_X - fontRegular.widthOfTextAtSize(dateText, 8),
    y: top - 31,
    size: 8,
    font: fontRegular,
    color: color(WHITE),
  });
  return bottom - 21;
}

function dibujarPaciente(
  page: PDFPage,
  y: number,
  dentista: DentistaRow,
  cotizacion: CotizacionCalculadaDTO,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  variant: PDFDesignVariant,
): number {
  const style = STYLES[variant];
  const doctorName = dentista.nombre;
  const labelSize = 7.5;
  const nameSize = 10;
  const doctorLines = dividirTextoPorAncho(doctorName, fontBold, nameSize, 220);
  const patientLines = dividirTextoPorAncho(cotizacion.paciente, fontBold, nameSize, 220);
  const nameLineCount = Math.max(doctorLines.length, patientLines.length);

  if (style.patientKind === 'editorial') {
    const labelY = y - 31;
    const nameY = y - 46;
    const bottomOffset = 61 + (nameLineCount - 1) * 12;
    page.drawText('DATOS DE LA COTIZACIÓN', { x: MARGIN_X, y: y - 12, size: 7.5, font: fontBold, color: color(TEAL) });
    page.drawText('Doctor(a):', { x: MARGIN_X, y: labelY, size: labelSize, font: fontRegular, color: color(MUTED) });
    doctorLines.forEach((linea, index) => page.drawText(linea, {
      x: MARGIN_X,
      y: nameY - index * 12,
      size: nameSize,
      font: fontBold,
      color: color(TEXT),
    }));
    page.drawText('Paciente:', { x: MARGIN_X + 265, y: labelY, size: labelSize, font: fontRegular, color: color(MUTED) });
    patientLines.forEach((linea, index) => page.drawText(linea, {
      x: MARGIN_X + 265,
      y: nameY - index * 12,
      size: nameSize,
      font: fontBold,
      color: color(TEXT),
    }));
    page.drawLine({ start: { x: MARGIN_X, y: y - bottomOffset }, end: { x: MARGIN_X + TABLE_WIDTH, y: y - bottomOffset }, thickness: 1, color: color(BORDER) });
    return y - 82 - (nameLineCount - 1) * 12;
  }

  const cardHeight = 62 + (nameLineCount - 1) * 12;
  drawRoundedRect(page, MARGIN_X, y - cardHeight, TABLE_WIDTH, cardHeight, variant === 'clinico-contemporaneo' ? 12 : 8, {
    color: color(SURFACE),
    borderColor: color(BORDER),
    borderWidth: 1,
  });
  page.drawText('Doctor(a):', { x: MARGIN_X + 16, y: y - 22, size: labelSize, font: fontRegular, color: color(MUTED) });
  doctorLines.forEach((linea, index) => page.drawText(linea, {
    x: MARGIN_X + 16,
    y: y - 40 - index * 12,
    size: nameSize,
    font: fontBold,
    color: color(NAVY),
  }));
  page.drawText('Paciente:', { x: MARGIN_X + 275, y: y - 22, size: labelSize, font: fontRegular, color: color(MUTED) });
  patientLines.forEach((linea, index) => page.drawText(linea, {
    x: MARGIN_X + 275,
    y: y - 40 - index * 12,
    size: nameSize,
    font: fontBold,
    color: color(TEXT),
  }));
  return y - cardHeight - 21;
}

function dibujarCabeceraTabla(
  page: PDFPage,
  topY: number,
  fontBold: PDFFont,
  simbolo: string,
  variant: PDFDesignVariant,
): number {
  const style = STYLES[variant];
  const height = style.headerRowHeight;
  const isEditorial = style.headerKind === 'editorial';
  const headerColor = isEditorial ? color([0.91, 0.96, 0.95]) : color(NAVY);
  const headerText = isEditorial ? color(TEAL_DARK) : color(WHITE);
  if (style.tableRadius > 0) {
    drawRoundedRect(page, MARGIN_X, topY - height, TABLE_WIDTH, height, style.tableRadius, { color: headerColor });
  } else {
    page.drawRectangle({ x: MARGIN_X, y: topY - height, width: TABLE_WIDTH, height, color: headerColor });
  }
  const baseline = topY - height / 2 - 3;
  const descriptionX = MARGIN_X + 70;
  const unitRightX = MARGIN_X + 430;
  const subtotalRightX = CONTENT_RIGHT_X;
  page.drawText('Pieza', { x: MARGIN_X + 12, y: baseline, size: style.rowFontSize, font: fontBold, color: headerText });
  page.drawText('Tratamiento / Procedimiento', { x: descriptionX, y: baseline, size: style.rowFontSize, font: fontBold, color: headerText });
  page.drawText('Cant.', { x: MARGIN_X + 332, y: baseline, size: style.rowFontSize, font: fontBold, color: headerText });
  const unitHeader = `P. Unit (${simbolo})`;
  const subtotalHeader = `Subtotal (${simbolo})`;
  page.drawText(unitHeader, { x: unitRightX - fontBold.widthOfTextAtSize(unitHeader, style.rowFontSize), y: baseline, size: style.rowFontSize, font: fontBold, color: headerText });
  page.drawText(subtotalHeader, { x: subtotalRightX - fontBold.widthOfTextAtSize(subtotalHeader, style.rowFontSize), y: baseline, size: style.rowFontSize, font: fontBold, color: headerText });
  return topY - height;
}

function alturaFila(linesCount: number, style: StyleConfig): number {
  const rowTrailingAir = 7;
  return Math.max(
    style.rowPadding * 2 + style.rowLineHeight,
    style.rowPadding + linesCount * style.rowLineHeight + rowTrailingAir,
  );
}

function dibujarFila(
  page: PDFPage,
  item: CotizacionCalculadaDTO['items'][number],
  index: number,
  topY: number,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  style: StyleConfig,
): number {
  const descriptionX = MARGIN_X + 70;
  const descriptionWidth = 225;
  const quantityX = MARGIN_X + 342;
  const unitRightX = MARGIN_X + 430;
  const subtotalRightX = CONTENT_RIGHT_X;
  const lines = dividirTextoPorAncho(item.nombre_servicio, fontRegular, style.rowFontSize, descriptionWidth);
  const rowHeight = alturaFila(lines.length, style);
  if (index % 2 === 0) {
    page.drawRectangle({ x: MARGIN_X, y: topY - rowHeight, width: TABLE_WIDTH, height: rowHeight, color: color(SURFACE_ALT) });
  }
  page.drawLine({ start: { x: MARGIN_X, y: topY - rowHeight }, end: { x: MARGIN_X + TABLE_WIDTH, y: topY - rowHeight }, thickness: 0.6, color: color(BORDER) });
  const textY = topY - style.rowPadding - style.rowFontSize;
  page.drawText(item.pieza_dental ? `#${item.pieza_dental}` : '-', { x: MARGIN_X + 12, y: textY, size: style.rowFontSize, font: fontRegular, color: color(TEXT) });
  lines.forEach((line, lineIndex) => page.drawText(line, { x: descriptionX, y: textY - lineIndex * style.rowLineHeight, size: style.rowFontSize, font: fontRegular, color: color(TEXT) }));
  page.drawText(item.cantidad.toString(), { x: quantityX, y: textY, size: style.rowFontSize, font: fontRegular, color: color(TEXT) });
  const unitText = item.precio_unitario_base.toFixed(2);
  const subtotalText = item.subtotal_bruto.toFixed(2);
  page.drawText(unitText, { x: unitRightX - fontRegular.widthOfTextAtSize(unitText, style.rowFontSize), y: textY, size: style.rowFontSize, font: fontRegular, color: color(TEXT) });
  page.drawText(subtotalText, { x: subtotalRightX - fontBold.widthOfTextAtSize(subtotalText, style.rowFontSize), y: textY, size: style.rowFontSize, font: fontBold, color: color(TEXT) });
  return rowHeight;
}

function alturaResumen(style: StyleConfig, rowsCount: number): number {
  if (style.summaryKind === 'editorial') {
    return 17 + Math.max(0, rowsCount - 1) * 21 + 2 + 7;
  }
  return 18 + rowsCount * 19;
}

function dibujarResumen(
  page: PDFPage,
  topY: number,
  cotizacion: CotizacionCalculadaDTO,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  variant: PDFDesignVariant,
): number {
  const style = STYLES[variant];
  const rows = [
    { label: 'Subtotal:', value: formatMoney(cotizacion.subtotal_bruto, cotizacion.moneda), bold: false },
    ...(cotizacion.descuento_porcentaje > 0 ? [{ label: `Descuento (${cotizacion.descuento_porcentaje}%):`, value: `- ${formatMoney(cotizacion.monto_descuento, cotizacion.moneda)}`, bold: false }] : []),
    { label: 'TOTAL NETO:', value: formatMoney(cotizacion.total_neto, cotizacion.moneda), bold: true },
  ];
  const rowHeight = style.summaryKind === 'editorial' ? 21 : 19;
  const height = alturaResumen(style, rows.length);
  const x = PAGE_WIDTH - MARGIN_X - style.summaryWidth;
  const bottom = topY - height;

  if (style.summaryKind === 'editorial') {
    page.drawLine({ start: { x, y: topY }, end: { x: x + style.summaryWidth, y: topY }, thickness: 1.3, color: color(TEAL) });
    page.drawLine({ start: { x, y: bottom }, end: { x: x + style.summaryWidth, y: bottom }, thickness: 0.8, color: color(BORDER) });
  } else {
    drawRoundedRect(page, x, bottom, style.summaryWidth, height, variant === 'clinico-contemporaneo' ? 12 : 8, {
      color: color(SURFACE),
      borderColor: color(BORDER),
      borderWidth: 1,
    });
    if (variant === 'clinico-contemporaneo') {
      drawRoundedRect(page, x, bottom, 5, height, 3, { color: color(TEAL) });
    }
  }

  rows.forEach((row, index) => {
    const font = row.bold ? fontBold : fontRegular;
    const size = row.bold && variant === 'clinico-contemporaneo' ? 11.5 : 9.2;
    const isFinalEditorialRow = style.summaryKind === 'editorial' && index === rows.length - 1;
    const topPadding = style.summaryKind === 'editorial' ? 17 : 18;
    const rowY = topY - topPadding - index * rowHeight - (isFinalEditorialRow ? 2 : 0);
    if (row.bold && index > 0) {
      const dividerY = rowY + (style.summaryKind === 'editorial' ? 12 : 10);
      const dividerInset = 14;
      page.drawLine({ start: { x: x + dividerInset, y: dividerY }, end: { x: x + style.summaryWidth - dividerInset, y: dividerY }, thickness: 0.7, color: color(BORDER) });
    }
    page.drawText(row.label, { x: x + 15, y: rowY, size, font, color: color([0, 0, 0]) });
    page.drawText(row.value, { x: CONTENT_RIGHT_X - font.widthOfTextAtSize(row.value, size), y: rowY, size, font, color: color([0, 0, 0]) });
  });
  return bottom;
}

function dibujarCabeceraAiry(
  page: PDFPage,
  dentista: DentistaRow,
  logo: PDFImage | null,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  palette: EditorialAiryPalette,
): EditorialAirySectionGeometry {
  const metrics = EDITORIAL_AIRY_METRICS;
  const spacing = EDITORIAL_AIRY_SPACING;
  const contacto = datosContacto(dentista);
  const lineas = textoContacto(fontRegular, contacto, EDITORIAL_AIRY_METRICS.contactMaxWidth);
  const title = 'PRESUPUESTO ODONTOLÓGICO';
  const clinic = dentista.clinica || 'Centro Odontológico Especializado';
  const top = PAGE_HEIGHT - metrics.pageTopOffset;
  const dividerY = top - metrics.headerDividerOffset;
  const logoY = top - metrics.logoYOffset;
  const titleY = top - metrics.titleOffset;
  const clinicY = top - metrics.clinicOffset;
  const contactY = top - metrics.contactOffset;
  const dateText = `Fecha: ${fechaLima(new Date())}`;
  const dateY = top - metrics.dateOffset;

  page.drawRectangle({
    x: MARGIN_X,
    y: top - metrics.brandBandOffset,
    width: TABLE_WIDTH,
    height: metrics.brandBandHeight,
    color: color(palette.primary),
  });
  if (logo) {
    dibujarLogo(
      page,
      logo,
      MARGIN_X + metrics.logoXOffset + metrics.logoInset,
      logoY + metrics.logoInset,
      metrics.logoSize - metrics.logoInset * 2,
      metrics.logoSize - metrics.logoInset * 2,
      'contain',
    );
  }
  page.drawText(title, {
    x: metrics.contentX,
    y: titleY,
    size: metrics.titleSize,
    font: fontBold,
    color: color(TEXT),
  });
  page.drawText(clinic, {
    x: metrics.contentX,
    y: clinicY,
    size: metrics.clinicSize,
    font: fontRegular,
    color: color(MUTED),
  });
  lineas.forEach((linea, index) => page.drawText(linea, {
    x: metrics.contentX,
    y: contactY - index * metrics.contactLineHeight,
    size: metrics.contactSize,
    font: fontRegular,
    color: color(TEXT),
  }));
  page.drawText(dateText, {
    x: CONTENT_RIGHT_X - fontRegular.widthOfTextAtSize(dateText, metrics.dateSize),
    y: dateY,
    size: metrics.dateSize,
    font: fontRegular,
    color: color(MUTED),
  });

  const titleText = medirTextoAiry(fontBold, metrics.titleSize, titleY, 1, metrics.contactLineHeight);
  const clinicText = medirTextoAiry(fontRegular, metrics.clinicSize, clinicY, 1, metrics.contactLineHeight);
  const contactText = lineas.length
    ? medirTextoAiry(fontRegular, metrics.contactSize, contactY, lineas.length, metrics.contactLineHeight)
    : null;
  const dateTextGeometry = medirTextoAiry(fontRegular, metrics.dateSize, dateY, 1, metrics.contactLineHeight);
  const logoTopY = logo ? logoY + metrics.logoSize - metrics.logoInset : titleText.topY;
  const logoBottomY = logo ? logoY + metrics.logoInset : titleText.bottomY;
  const contentTopY = Math.max(titleText.topY, clinicText.topY, contactText?.topY ?? clinicText.topY, dateTextGeometry.topY, logoTopY);
  const contentBottomY = Math.min(titleText.bottomY, clinicText.bottomY, contactText?.bottomY ?? clinicText.bottomY, dateTextGeometry.bottomY, logoBottomY);
  const brandAccent = crearLineaAiry('brand-accent', top - metrics.brandBandOffset);
  const boundary = crearLineaAiry('section-boundary', dividerY);
  dibujarLineaAiry(page, boundary, metrics.headerDividerThickness, color(BORDER));

  return {
    topY: top,
    contentTopY,
    contentBottomY,
    bottomLineY: dividerY,
    nextSectionY: dividerY - spacing.headerToPatientStart,
    lineRole: 'section-boundary',
    lines: [brandAccent, boundary],
    pageIndex: 0,
  };
}

function dibujarPacienteAiry(
  page: PDFPage,
  topY: number,
  dentista: DentistaRow,
  cotizacion: CotizacionCalculadaDTO,
  fontRegular: PDFFont,
  fontBold: PDFFont,
): EditorialAirySectionGeometry {
  const metrics = EDITORIAL_AIRY_METRICS;
  const spacing = EDITORIAL_AIRY_SPACING;
  const doctorName = nombreDoctorSinTratamiento(dentista.nombre);
  const doctorLines = dividirTextoPorAncho(doctorName, fontBold, metrics.patientNameSize, metrics.patientColumnWidth);
  const patientLines = dividirTextoPorAncho(cotizacion.paciente, fontBold, metrics.patientNameSize, metrics.patientColumnWidth);
  const labelY = topY - spacing.patientLabelOffset;
  const labelText = medirTextoAiry(fontRegular, metrics.patientLabelSize, labelY, 1, metrics.patientLineHeight);
  const nameY = labelText.bottomY
    - spacing.patientLabelToName
    - fontBold.heightAtSize(metrics.patientNameSize);
  const doctorText = medirTextoAiry(fontBold, metrics.patientNameSize, nameY, doctorLines.length, metrics.patientLineHeight);
  const patientText = medirTextoAiry(fontBold, metrics.patientNameSize, nameY, patientLines.length, metrics.patientLineHeight);

  page.drawText('Doctor:', {
    x: MARGIN_X,
    y: labelY,
    size: metrics.patientLabelSize,
    font: fontRegular,
    color: color(MUTED),
  });
  doctorLines.forEach((linea, index) => page.drawText(linea, {
    x: MARGIN_X,
    y: nameY - index * metrics.patientLineHeight,
    size: metrics.patientNameSize,
    font: fontBold,
    color: color(TEXT),
  }));
  page.drawText('Paciente:', {
    x: metrics.patientColumnX,
    y: labelY,
    size: metrics.patientLabelSize,
    font: fontRegular,
    color: color(MUTED),
  });
  patientLines.forEach((linea, index) => page.drawText(linea, {
    x: metrics.patientColumnX,
    y: nameY - index * metrics.patientLineHeight,
    size: metrics.patientNameSize,
    font: fontBold,
    color: color(TEXT),
  }));

  const contentBottomY = Math.min(doctorText.bottomY, patientText.bottomY);
  const dividerY = contentBottomY - spacing.patientNameToRule;
  const boundary = crearLineaAiry('section-boundary', dividerY);
  dibujarLineaAiry(page, boundary, metrics.patientDividerThickness, color(BORDER));
  return {
    topY,
    contentTopY: labelText.topY,
    contentBottomY,
    bottomLineY: dividerY,
    nextSectionY: dividerY - spacing.patientRuleToTable,
    lineRole: 'section-boundary',
    lines: [boundary],
    pageIndex: 0,
  };
}

function dibujarCabeceraTablaAiry(
  page: PDFPage,
  topY: number,
  fontBold: PDFFont,
  simbolo: string,
  pageIndex: number,
  palette: EditorialAiryPalette,
): EditorialAiryTableGeometry {
  const metrics = EDITORIAL_AIRY_METRICS;
  const headerColor = color(palette.soft);
  const headerText = color(palette.dark);
  const height = metrics.tableHeaderHeight;
  const headerBottomY = topY - height;
  const baseline = topY - height / 2 - metrics.tableHeaderBaselineOffset;
  page.drawRectangle({ x: MARGIN_X, y: headerBottomY, width: TABLE_WIDTH, height, color: headerColor });
  page.drawText('Pieza', { x: MARGIN_X + metrics.tableCellInset, y: baseline, size: metrics.rowFontSize, font: fontBold, color: headerText });
  page.drawText('Tratamiento / Procedimiento', { x: metrics.tableDescriptionX, y: baseline, size: metrics.rowFontSize, font: fontBold, color: headerText });
  page.drawText('Cant.', { x: metrics.tableQuantityHeaderX, y: baseline, size: metrics.rowFontSize, font: fontBold, color: headerText });
  const unitHeader = `P. Unit (${simbolo})`;
  const subtotalHeader = `Subtotal (${simbolo})`;
  page.drawText(unitHeader, {
    x: metrics.tableUnitRightX - fontBold.widthOfTextAtSize(unitHeader, metrics.rowFontSize),
    y: baseline,
    size: metrics.rowFontSize,
    font: fontBold,
    color: headerText,
  });
  page.drawText(subtotalHeader, {
    x: CONTENT_RIGHT_X - fontBold.widthOfTextAtSize(subtotalHeader, metrics.rowFontSize),
    y: baseline,
    size: metrics.rowFontSize,
    font: fontBold,
    color: headerText,
  });
  const textGeometry = medirTextoAiry(fontBold, metrics.rowFontSize, baseline, 1, metrics.rowLineHeight);
  return {
    topY,
    contentTopY: textGeometry.topY,
    contentBottomY: headerBottomY,
    bottomLineY: null,
    nextSectionY: headerBottomY,
    lineRole: 'table-internal',
    lines: [],
    pageIndex,
    cursorY: headerBottomY,
  };
}

function medirFilaAiry(linesCount: number, font: PDFFont): { textHeight: number; rowHeight: number } {
  const metrics = EDITORIAL_AIRY_METRICS;
  const sample = medirTextoAiry(font, metrics.rowFontSize, 0, linesCount, metrics.rowLineHeight);
  return {
    textHeight: sample.height,
    rowHeight: EDITORIAL_AIRY_SPACING.rowTopPadding + sample.height + EDITORIAL_AIRY_SPACING.rowBottomPadding,
  };
}

function dibujarFilaAiry(
  page: PDFPage,
  item: CotizacionCalculadaDTO['items'][number],
  index: number,
  topY: number,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  pageIndex: number,
): EditorialAiryRowGeometry {
  const metrics = EDITORIAL_AIRY_METRICS;
  const lines = dividirTextoPorAncho(item.nombre_servicio, fontRegular, metrics.rowFontSize, metrics.tableDescriptionWidth);
  const { rowHeight } = medirFilaAiry(lines.length, fontRegular);
  const textY = topY - EDITORIAL_AIRY_SPACING.rowTopPadding - fontRegular.heightAtSize(metrics.rowFontSize);
  const textGeometry = medirTextoAiry(fontRegular, metrics.rowFontSize, textY, lines.length, metrics.rowLineHeight);
  const bottomLineY = topY - rowHeight;
  if (index % 2 === 0) {
    page.drawRectangle({ x: MARGIN_X, y: bottomLineY, width: TABLE_WIDTH, height: rowHeight, color: color(SURFACE_ALT) });
  }
  const rowLine = crearLineaAiry('table-internal', bottomLineY);
  dibujarLineaAiry(page, rowLine, 0.6, color(BORDER));
  page.drawText(item.pieza_dental ? `#${item.pieza_dental}` : '-', {
    x: MARGIN_X + metrics.tableCellInset,
    y: textY,
    size: metrics.rowFontSize,
    font: fontRegular,
    color: color(TEXT),
  });
  lines.forEach((linea, lineIndex) => page.drawText(linea, {
    x: metrics.tableDescriptionX,
    y: textY - lineIndex * metrics.rowLineHeight,
    size: metrics.rowFontSize,
    font: fontRegular,
    color: color(TEXT),
  }));
  page.drawText(item.cantidad.toString(), {
    x: metrics.tableQuantityX,
    y: textY,
    size: metrics.rowFontSize,
    font: fontRegular,
    color: color(TEXT),
  });
  const unitText = item.precio_unitario_base.toFixed(2);
  const subtotalText = item.subtotal_bruto.toFixed(2);
  page.drawText(unitText, {
    x: metrics.tableUnitRightX - fontRegular.widthOfTextAtSize(unitText, metrics.rowFontSize),
    y: textY,
    size: metrics.rowFontSize,
    font: fontRegular,
    color: color(TEXT),
  });
  page.drawText(subtotalText, {
    x: CONTENT_RIGHT_X - fontBold.widthOfTextAtSize(subtotalText, metrics.rowFontSize),
    y: textY,
    size: metrics.rowFontSize,
    font: fontBold,
    color: color(TEXT),
  });
  return {
    topY,
    contentTopY: textGeometry.topY,
    contentBottomY: textGeometry.bottomY,
    bottomLineY,
    nextSectionY: bottomLineY,
    lineRole: 'table-internal',
    lines: [rowLine],
    pageIndex,
    rowHeight,
  };
}

function calcularResumenAiry(
  topY: number,
  rowsCount: number,
  fontRegular: PDFFont,
  fontBold: PDFFont,
): EditorialAirySummaryMetrics {
  const metrics = EDITORIAL_AIRY_METRICS;
  const spacing = EDITORIAL_AIRY_SPACING;
  const firstRowY = topY - spacing.summaryTopPadding - fontRegular.heightAtSize(metrics.summaryTextSize);
  const totalRowY = firstRowY - Math.max(0, rowsCount - 1) * spacing.summaryRowHeight - spacing.summaryTotalOffset;
  const totalText = medirTextoAiry(fontBold, metrics.summaryTextSize, totalRowY, 1, spacing.summaryRowHeight);
  const bottomLineY = totalText.bottomY - spacing.summaryBottomPadding;
  const middleLineY = totalText.topY + spacing.summaryDividerOffset;
  return {
    height: topY - bottomLineY,
    firstRowY,
    totalRowY,
    totalText,
    middleLineY,
  };
}

function dibujarResumenAiry(
  page: PDFPage,
  topY: number,
  cotizacion: CotizacionCalculadaDTO,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  pageIndex: number,
  palette: EditorialAiryPalette,
): EditorialAirySectionGeometry {
  const metrics = EDITORIAL_AIRY_METRICS;
  const spacing = EDITORIAL_AIRY_SPACING;
  const rows = [
    { label: 'Subtotal:', value: formatMoney(cotizacion.subtotal_bruto, cotizacion.moneda), bold: false },
    ...(cotizacion.descuento_porcentaje > 0 ? [{ label: `Descuento (${cotizacion.descuento_porcentaje}%):`, value: `- ${formatMoney(cotizacion.monto_descuento, cotizacion.moneda)}`, bold: false }] : []),
    { label: 'TOTAL NETO:', value: formatMoney(cotizacion.total_neto, cotizacion.moneda), bold: true },
  ];
  const summary = calcularResumenAiry(topY, rows.length, fontRegular, fontBold);
  const bottomLineY = topY - summary.height;
  const x = PAGE_WIDTH - MARGIN_X - metrics.summaryWidth;
  const topLine = crearLineaAiry('section-boundary', topY, x, x + metrics.summaryWidth);
  const middleLine = crearLineaAiry('summary-internal', summary.middleLineY, x, x + metrics.summaryWidth);
  const bottomLine = crearLineaAiry('section-boundary', bottomLineY, x, x + metrics.summaryWidth);
  dibujarLineaAiry(page, topLine, metrics.summaryTopThickness, color(palette.primary));
  dibujarLineaAiry(page, middleLine, metrics.summaryInternalThickness, color(BORDER));
  dibujarLineaAiry(page, bottomLine, metrics.summaryBottomThickness, color(BORDER));

  rows.forEach((row, index) => {
    const font = row.bold ? fontBold : fontRegular;
    const rowY = index === rows.length - 1
      ? summary.totalRowY
      : summary.firstRowY - index * spacing.summaryRowHeight;
    page.drawText(row.label, {
      x: x + metrics.summaryLabelInset,
      y: rowY,
      size: metrics.summaryTextSize,
      font,
      color: color([0, 0, 0]),
    });
    page.drawText(row.value, {
      x: CONTENT_RIGHT_X - font.widthOfTextAtSize(row.value, metrics.summaryTextSize),
      y: rowY,
      size: metrics.summaryTextSize,
      font,
      color: color([0, 0, 0]),
    });
  });

  const firstText = medirTextoAiry(fontRegular, metrics.summaryTextSize, summary.firstRowY, 1, spacing.summaryRowHeight);
  return {
    topY,
    contentTopY: firstText.topY,
    contentBottomY: summary.totalText.bottomY,
    bottomLineY,
    nextSectionY: bottomLineY,
    lineRole: 'section-boundary',
    lines: [topLine, middleLine, bottomLine],
    pageIndex,
  };
}

function dibujarContinuacionAiry(
  page: PDFPage,
  fontBold: PDFFont,
  label: string,
  palette: EditorialAiryPalette,
): EditorialAiryLineGeometry {
  const metrics = EDITORIAL_AIRY_METRICS;
  page.drawRectangle({
    x: MARGIN_X,
    y: metrics.continuationBandY,
    width: TABLE_WIDTH,
    height: metrics.continuationBandHeight,
    color: color(palette.primary),
  });
  page.drawText(label, {
    x: MARGIN_X,
    y: metrics.continuationTitleY,
    size: metrics.continuationTitleSize,
    font: fontBold,
    color: color(MUTED),
  });
  return crearLineaAiry('page-chrome', metrics.continuationBandY + metrics.continuationBandHeight / 2);
}

function dibujarPieAiry(paginas: PDFPage[], font: PDFFont): EditorialAirySectionGeometry[] {
  const metrics = EDITORIAL_AIRY_METRICS;
  return paginas.map((page, index) => {
    const text = `Presupuesto válido por 15 días calendario. Generado automáticamente por DentoBot - Página ${index + 1} de ${paginas.length}`;
    page.drawText(text, { x: MARGIN_X, y: metrics.footerY, size: metrics.footerSize, font, color: color([0.5, 0.53, 0.55]) });
    const geometry = medirTextoAiry(font, metrics.footerSize, metrics.footerY, 1, metrics.footerSize);
    return {
      topY: geometry.topY,
      contentTopY: geometry.topY,
      contentBottomY: geometry.bottomY,
      bottomLineY: null,
      nextSectionY: geometry.bottomY,
      lineRole: 'none',
      lines: [],
      pageIndex: index,
    };
  });
}

function validarDocumentoAiry(document: EditorialAiryDocumentGeometry): void {
  validarSeccionAiry(document.header, 'encabezado Aire');
  validarSeccionAiry(document.patient, 'Doctor/Paciente Aire');
  validarOrdenAiry(document.header, document.patient, 'encabezado → Doctor/Paciente');
  if (!document.tablePages.length) throw new Error('AIRY_GEOMETRY_INVALID: no existe tabla');
  document.tablePages.forEach((table, index) => validarSeccionAiry(table, `tabla Aire página ${index + 1}`));
  for (let index = 1; index < document.tablePages.length; index += 1) {
    const previous = document.tablePages[index - 1];
    const current = document.tablePages[index];
    if (current.pageIndex !== previous.pageIndex + 1 || current.topY !== CONTINUATION_TOP_Y) {
      throw new Error('AIRY_GEOMETRY_INVALID: página de continuación fuera de ritmo');
    }
  }
  validarOrdenAiry(document.patient, document.tablePages[0], 'Doctor/Paciente → tabla');
  validarSeccionAiry(document.summary, 'resumen financiero Aire');
  const lastTable = document.tablePages[document.tablePages.length - 1];
  if (document.summary.pageIndex === lastTable.pageIndex) {
    validarOrdenAiry(lastTable, document.summary, 'tabla → resumen');
  } else if (document.summary.pageIndex !== lastTable.pageIndex + 1) {
    throw new Error('AIRY_GEOMETRY_INVALID: salto de página inesperado antes del resumen');
  }
  if (document.summary.bottomLineY !== null && document.summary.bottomLineY < TABLE_BOTTOM_Y) {
    throw new Error('AIRY_GEOMETRY_INVALID: resumen fuera del área imprimible');
  }
  validarTokensEspaciadoAiry();
  document.footerPages.forEach((footer, index) => validarSeccionAiry(footer, `pie Aire página ${index + 1}`));
  const lastContentPage = Math.max(lastTable.pageIndex, document.summary.pageIndex);
  if (document.footerPages.length !== lastContentPage + 1) {
    throw new Error('AIRY_GEOMETRY_INVALID: pies de página incompletos');
  }
}

export async function renderizarEditorialAiry(
  pdfDoc: PDFDocument,
  cotizacion: CotizacionCalculadaDTO,
  dentista: DentistaRow,
  logo: PDFImage | null,
  fontRegular: PDFFont,
  fontBold: PDFFont,
  simbolo: string,
): Promise<Uint8Array> {
  const palette = obtenerPaletaEditorialAiry(dentista.paleta_color);
  const spacing = EDITORIAL_AIRY_SPACING;
  const paginas: PDFPage[] = [];
  const primeraPagina = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  paginas.push(primeraPagina);
  const header = dibujarCabeceraAiry(primeraPagina, dentista, logo, fontRegular, fontBold, palette);
  const patient = dibujarPacienteAiry(primeraPagina, header.nextSectionY, dentista, cotizacion, fontRegular, fontBold);
  let table = dibujarCabeceraTablaAiry(primeraPagina, patient.nextSectionY, fontBold, simbolo, 0, palette);
  const tablePages: EditorialAiryTableGeometry[] = [table];

  for (const [index, item] of cotizacion.items.entries()) {
    const lines = dividirTextoPorAncho(item.nombre_servicio, fontRegular, EDITORIAL_AIRY_METRICS.rowFontSize, EDITORIAL_AIRY_METRICS.tableDescriptionWidth);
    const estimatedHeight = medirFilaAiry(lines.length, fontRegular).rowHeight;
    if (table.cursorY - estimatedHeight < TABLE_BOTTOM_Y) {
      const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      paginas.push(page);
      dibujarContinuacionAiry(page, fontBold, 'PRESUPUESTO ODONTOLÓGICO · CONTINUACIÓN', palette);
      table = dibujarCabeceraTablaAiry(page, CONTINUATION_TOP_Y, fontBold, simbolo, paginas.length - 1, palette);
      tablePages.push(table);
    }
    const row = dibujarFilaAiry(
      paginas[paginas.length - 1],
      item,
      index,
      table.cursorY,
      fontRegular,
      fontBold,
      table.pageIndex,
    );
    table.cursorY = row.bottomLineY ?? table.cursorY;
    table.contentBottomY = row.contentBottomY;
    table.bottomLineY = row.bottomLineY;
    table.nextSectionY = table.cursorY - spacing.summarySectionGap;
    table.lines.push(...row.lines);
  }

  const summaryRowsCount = cotizacion.descuento_porcentaje > 0 ? 3 : 2;
  const summaryHeight = calcularResumenAiry(0, summaryRowsCount, fontRegular, fontBold).height;
  let summaryTopY = table.cursorY - spacing.summarySectionGap;
  let summaryPageIndex = table.pageIndex;
  if (summaryTopY - summaryHeight < TABLE_BOTTOM_Y) {
    const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    paginas.push(page);
    dibujarContinuacionAiry(page, fontBold, 'PRESUPUESTO ODONTOLÓGICO · RESUMEN', palette);
    summaryPageIndex = paginas.length - 1;
    summaryTopY = CONTINUATION_TOP_Y - spacing.summarySectionGap;
  }
  if (summaryPageIndex === table.pageIndex) table.nextSectionY = summaryTopY;
  const summary = dibujarResumenAiry(
    paginas[paginas.length - 1],
    summaryTopY,
    cotizacion,
    fontRegular,
    fontBold,
    summaryPageIndex,
    palette,
  );
  const footerPages = dibujarPieAiry(paginas, fontRegular);
  const documentGeometry: EditorialAiryDocumentGeometry = {
    header,
    patient,
    tablePages,
    summary,
    footerPages,
  };
  validarDocumentoAiry(documentGeometry);
  return await pdfDoc.save();
}

function dibujarPie(paginas: PDFPage[], font: PDFFont): void {
  paginas.forEach((page, index) => page.drawText(
    `Presupuesto válido por 15 días calendario. Generado automáticamente por DentoBot - Página ${index + 1} de ${paginas.length}`,
    { x: MARGIN_X, y: 40, size: 8, font, color: color([0.5, 0.53, 0.55]) },
  ));
}

export async function generarCotizacionPDFModelo(
  cotizacion: CotizacionCalculadaDTO,
  dentista: DentistaRow,
  variant: PDFDesignVariant,
  options: PDFDesignPreviewOptions = {},
): Promise<Uint8Array> {
  const style = STYLES[variant];
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const fontRegular = style.useInter
    ? await pdfDoc.embedFont(await Deno.readFile(new URL('../assets/fonts/Inter-Regular.ttf', import.meta.url)))
    : await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = style.useInter
    ? await pdfDoc.embedFont(await Deno.readFile(new URL('../assets/fonts/Inter-SemiBold.ttf', import.meta.url)))
    : await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const logo = await cargarLogo(pdfDoc, options.logoBytes);
  const simbolo = currencySymbol(cotizacion.moneda || dentista.moneda);

  if (style.editorialMode === 'airy') {
    return await renderizarEditorialAiry(
      pdfDoc,
      cotizacion,
      dentista,
      logo,
      fontRegular,
      fontBold,
      simbolo,
    );
  }

  const paginas: PDFPage[] = [];

  const primeraPagina = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  paginas.push(primeraPagina);
  let y = dibujarCabecera(primeraPagina, dentista, logo, fontRegular, fontBold, variant);
  y = dibujarPaciente(primeraPagina, y, dentista, cotizacion, fontRegular, fontBold, variant);
  y = dibujarCabeceraTabla(primeraPagina, y, fontBold, simbolo, variant);

  for (const [index, item] of cotizacion.items.entries()) {
    const lines = dividirTextoPorAncho(item.nombre_servicio, fontRegular, style.rowFontSize, 225);
    const estimatedHeight = alturaFila(lines.length, style);
    if (y - estimatedHeight < TABLE_BOTTOM_Y) {
      const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      paginas.push(page);
      page.drawRectangle({ x: MARGIN_X, y: PAGE_HEIGHT - 31, width: TABLE_WIDTH, height: 4, color: color(TEAL) });
      page.drawText('PRESUPUESTO ODONTOLÓGICO · CONTINUACIÓN', { x: MARGIN_X, y: PAGE_HEIGHT - 24, size: 7.5, font: fontBold, color: color(MUTED) });
      y = dibujarCabeceraTabla(page, CONTINUATION_TOP_Y, fontBold, simbolo, variant);
    }
    const rowHeight = dibujarFila(paginas[paginas.length - 1], item, index, y, fontRegular, fontBold, style);
    y -= rowHeight;
  }

  const summaryRowsCount = cotizacion.descuento_porcentaje > 0 ? 3 : 2;
  const summaryHeight = alturaResumen(style, summaryRowsCount);
  const summarySectionGap = 22;
  const summaryTopGap = 16;
  if (y - summaryHeight - summarySectionGap < TABLE_BOTTOM_Y) {
    const page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    paginas.push(page);
    page.drawRectangle({ x: MARGIN_X, y: PAGE_HEIGHT - 31, width: TABLE_WIDTH, height: 4, color: color(TEAL) });
    page.drawText('PRESUPUESTO ODONTOLÓGICO · RESUMEN', { x: MARGIN_X, y: PAGE_HEIGHT - 24, size: 7.5, font: fontBold, color: color(MUTED) });
    y = dibujarCabeceraTabla(page, CONTINUATION_TOP_Y, fontBold, simbolo, variant);
  }
  dibujarResumen(paginas[paginas.length - 1], y - summaryTopGap, cotizacion, fontRegular, fontBold, variant);
  dibujarPie(paginas, fontRegular);
  return await pdfDoc.save();
}
