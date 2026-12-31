/** Idioma cuya lista de palabras átonas se aplica a una palabra. */
export type ReglaDeAtonas = 'espanol' | 'ingles' | 'ninguna';

const ATONAS_DEL_ESPANOL = new Set([
  // artículos
  ...['el', 'la', 'los', 'las', 'lo'],
  // posesivos antepuestos
  ...['mi', 'tu', 'su', 'mis', 'tus', 'sus'],
  // clíticos
  ...['me', 'te', 'se', 'le', 'les', 'nos'],
  // preposiciones
  ...['a', 'de', 'en', 'con', 'por', 'sin', 'para', 'tras', 'desde', 'sobre', 'entre', 'hasta'],
  // conjunciones
  ...['y', 'e', 'o', 'u', 'ni', 'que', 'si', 'pero', 'mas', 'aunque', 'porque', 'pues'],
  // relativos sin tilde
  ...['quien', 'donde', 'cuando', 'como', 'cual'],
  // contracciones
  ...['al', 'del'],
]);

const ATONAS_DEL_INGLES = new Set([
  // artículos
  ...['a', 'an', 'the'],
  // preposiciones
  ...['of', 'to', 'in', 'on', 'at', 'by', 'for', 'from', 'with', 'as', 'into', 'than'],
  // conjunciones
  ...['and', 'but', 'or', 'nor', 'if', 'that', 'because'],
  // auxiliares
  ...['am', 'is', 'are', 'was', 'were', 'be', 'been', 'do', 'does', 'did', 'have', 'has', 'had'],
  ...['can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must'],
  // pronombres y posesivos antepuestos
  ...['i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them'],
  ...['my', 'your', 'his', 'its', 'our', 'their'],
  // pronombre más auxiliar
  ...["i'm", "you're", "he's", "she's", "it's", "we're", "they're"],
  ...["i've", "you've", "we've", "they've", "i'd", "you'd", "he'd", "she'd", "we'd", "they'd"],
  ...["i'll", "you'll", "he'll", "she'll", "it'll", "we'll", "they'll"],
]);

/**
 * Palabras gramaticales del español que CMU incluye solo por aparecer en nombres
 * propios (El Paso, De Niro). Nunca se leen en inglés: en «el flow» o «con cash»
 * son español aunque su vecina sea inglesa.
 */
const PARTICULAS_DEL_ESPANOL = new Set([
  ...['el', 'la', 'los', 'las', 'lo', 'un', 'una', 'mi', 'tu', 'su', 'mis', 'tus', 'sus'],
  ...['te', 'se', 'le', 'les', 'nos', 'de', 'del', 'al', 'en', 'con', 'por', 'para', 'tras'],
  ...['que', 'si', 'ni', 'pero', 'mas', 'como', 'es'],
]);

export function esParticulaDelEspanol(forma: string): boolean {
  return PARTICULAS_DEL_ESPANOL.has(forma);
}

/** Átonas que también son formas verbales. */
const ATONAS_QUE_PUEDEN_SER_VERBO = new Set(['como', 'para', 'entre', 'sobre']);

/** Palabras tras las que viene un verbo: clíticos, `no` y pronombres sujeto. */
const ANTECEDEN_A_VERBO = new Set([
  ...['me', 'te', 'se', 'lo', 'la', 'le', 'los', 'las', 'les', 'nos', 'no'],
  ...['yo', 'tú', 'vos', 'él', 'ella', 'usted', 'nosotros', 'nosotras'],
  ...['ustedes', 'ellos', 'ellas'],
]);

/** Palabras tras las que «sobre» es sustantivo. */
const ANTECEDEN_A_SUSTANTIVO = new Set([
  ...['el', 'un', 'este', 'ese', 'aquel', 'mi', 'tu', 'su', 'del', 'al'],
  ...['cada', 'otro', 'algún', 'ningún'],
]);

/** Conjunciones que no siguen a una preposición ni a un comparativo: antes va un verbo. */
const SIGUEN_A_VERBO = new Set(['y', 'e', 'o', 'u', 'ni']);

function esTonicaPorContexto(
  forma: string,
  anterior: string | undefined,
  siguiente: string | undefined,
): boolean {
  if (forma === 'sobre' && anterior !== undefined && ANTECEDEN_A_SUSTANTIVO.has(anterior)) {
    return true;
  }
  if (!ATONAS_QUE_PUEDEN_SER_VERBO.has(forma)) return false;
  if (siguiente !== undefined && SIGUEN_A_VERBO.has(siguiente)) return true;
  return anterior !== undefined && ANTECEDEN_A_VERBO.has(anterior);
}

/** Indica si una palabra es átona dentro del verso, dadas sus palabras vecinas. */
export function esAtona(
  forma: string,
  regla: ReglaDeAtonas,
  anterior: string | undefined,
  siguiente?: string,
): boolean {
  if (regla === 'ninguna') return false;
  if (regla === 'ingles') return ATONAS_DEL_INGLES.has(forma);
  return ATONAS_DEL_ESPANOL.has(forma) && !esTonicaPorContexto(forma, anterior, siguiente);
}
