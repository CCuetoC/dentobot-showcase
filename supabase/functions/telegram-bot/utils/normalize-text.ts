/**
 * Normaliza texto para comparaciones de catálogo sin alterar el nombre canónico.
 * La puntuación se convierte en espacios para no unir palabras accidentalmente.
 */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
