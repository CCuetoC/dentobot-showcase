import { normalizarTexto } from './normalize-text.ts';

const PALABRAS_COMUNES = new Set([
  'a', 'al', 'con', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'para',
  'por', 'que', 'un', 'una', 'y',
]);

export function obtenerCandidatosCompatibles(texto: string, catalogoNombres: string[]): string[] {
  const palabrasEntrada = new Set(
    normalizarTexto(texto)
      .split(' ')
      .filter((palabra) => palabra.length > 2 && !PALABRAS_COMUNES.has(palabra)),
  );

  if (palabrasEntrada.size === 0) return [];

  return [...new Set(catalogoNombres.filter((nombre) => {
    const palabrasNombre = normalizarTexto(nombre).split(' ').filter(Boolean);
    return palabrasNombre.some((palabra) => palabrasEntrada.has(palabra));
  }))];
}

export function mensajeErrorExtraccion(
  error: unknown,
  texto: string,
  catalogoNombres: string[],
): string {
  const message = error instanceof Error ? error.message : String(error);

  if (/^(OPENAI|GEMINI)_EXTRACTION_INVALID_SCHEMA: items/u.test(message)) {
    const candidatos = obtenerCandidatosCompatibles(texto, catalogoNombres);
    if (candidatos.length >= 2 && candidatos.length <= 6) {
      return [
        `⚠️ Encontré varias opciones para "${texto.trim().slice(0, 80)}". Elige una:`,
        ...candidatos.map((nombre, index) => `${index + 1}. ${nombre}`),
        'Responde con el nombre de la opción o envía nuevamente el procedimiento con más detalles, por texto o audio.',
      ].join('\n');
    }
    if (candidatos.length > 6) {
      return '⚠️ Encontré varias opciones compatibles. Indica el tipo, la zona o la variante del procedimiento y envía nuevamente el mensaje, por texto o audio.';
    }
    return '⚠️ No pude identificar con precisión el procedimiento. Indica el nombre o la variante y envía nuevamente el mensaje, por texto o audio.';
  }

  if (/^(OPENAI|GEMINI)_EXTRACTION_(HTTP_\d+|TIMEOUT|EMPTY_CONTENT|INVALID_JSON|INVALID_RESPONSE|INCOMPLETE|NOT_CONFIGURED)$/.test(message)) {
    return '⚠️ No pude interpretar la orden clínica en este momento. Intenta enviarla nuevamente por texto o audio.';
  }

  return '❌ No pude procesar la orden clínica. Describe el paciente y el procedimiento e inténtalo nuevamente.';
}
