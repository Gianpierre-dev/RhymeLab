const SALTOS = /\r\n?|[\u2028\u2029]/g;
/** Espacios de ancho fijo o irrompibles que dejan los procesadores de texto. */
const ESPACIOS = /[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g;
/** Guion opcional, espacio de ancho cero, unión de palabras y marca de orden. */
const INVISIBLES = /\u00ad|\u200b|\u2060|\ufeff/g;

/** Cierre de uno o más bloques seguidos, o un salto: ahí termina una línea. */
const FIN_DE_LINEA = /(?:<\/(?:p|div|h[1-6]|li|tr|blockquote)>\s*)+|<br\b[^>]*>/gi;

/**
 * Texto de un portapapeles que solo trae HTML, con una línea por bloque.
 * `extraer` devuelve el contenido de un documento HTML sin sus etiquetas.
 */
export function textoDeHtml(html: string, extraer: (html: string) => string): string {
  const conSaltos = html.replace(/\s+/g, ' ').replace(FIN_DE_LINEA, '$&\n');
  return extraer(conSaltos)
    .split('\n')
    .map((linea) => linea.trim())
    .join('\n')
    .trim();
}

/** Deja el texto pegado sin caracteres invisibles que alteren el análisis. */
export function limpiarPegado(texto: string): string {
  return texto.replace(SALTOS, '\n').replace(ESPACIOS, ' ').replace(INVISIBLES, '');
}
