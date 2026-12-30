/** Letras que se buscan igual con o sin su signo. La ñ se conserva: «año» no es «ano». */
const EQUIVALENTES: Readonly<Record<string, string>> = {
  a: 'áàâäã',
  e: 'éèêë',
  i: 'íìîï',
  o: 'óòôöõ',
  u: 'úùûü',
  c: 'ç',
};

const SIN_SIGNO = new Map(
  Object.entries(EQUIVALENTES).flatMap(([letra, variantes]) =>
    [...variantes].map((variante): [string, string] => [variante, letra]),
  ),
);
const CON_SIGNO = new RegExp(`[${[...SIN_SIGNO.keys()].join('')}]`, 'g');

/**
 * Los 32 signos de ASCII. Separan palabras: si no, PostgreSQL leería «calle/fuego» como
 * una ruta, «calle.fuego» como un dominio y «<fuego>» como una etiqueta.
 */
const PUNTUACION = /[!-/:-@[-`{-~]/g;

/**
 * Forma en que se indexan y se buscan las palabras. Si cambia, hay que volver a
 * indexar las letras guardadas: la migración 0003 aplica las mismas equivalencias.
 */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFC')
    .toLowerCase()
    .replace(PUNTUACION, ' ')
    .replace(CON_SIGNO, (letra) => SIN_SIGNO.get(letra) ?? letra);
}
