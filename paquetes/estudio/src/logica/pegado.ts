const SALTOS = /\r\n?|[\u2028\u2029]/g;
/** Espacios de ancho fijo o irrompibles que dejan los procesadores de texto. */
const ESPACIOS = /[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g;
/** Guion opcional, espacio de ancho cero, unión de palabras y marca de orden. */
const INVISIBLES = /\u00ad|\u200b|\u2060|\ufeff/g;

/** Deja el texto pegado sin caracteres invisibles que alteren el análisis. */
export function limpiarPegado(texto: string): string {
  return texto.replace(SALTOS, '\n').replace(ESPACIOS, ' ').replace(INVISIBLES, '');
}
