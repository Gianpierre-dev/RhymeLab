import type { SilabaCruda } from './silabeo';

const VOCALES_SIN_TILDE = new Set(['a', 'e', 'i', 'o', 'u', 'ü']);
const VOCALES = new Set([...VOCALES_SIN_TILDE, 'á', 'é', 'í', 'ó', 'ú']);
const TERMINACION_ADVERBIAL = 'mente';
const SILABAS_DE_LA_TERMINACION = 2;
const MINIMO_DE_SILABAS_DE_ADVERBIO = 4;

/** Palabras de cuatro o más sílabas que terminan en `-mente` sin ser adverbios. */
const NO_ADVERBIOS = new Set([
  'alimente',
  'argumente',
  'atormente',
  'complemente',
  'condimente',
  'documente',
  'experimente',
  'fundamente',
  'implemente',
  'incremente',
  'inclemente',
  'instrumente',
  'ornamente',
  'parlamente',
  'reglamente',
  'salpimente',
  'sedimente',
  'suplemente',
  'vehemente',
]);

/** Sin tilde, la palabra es llana si termina en vocal, `n` o `s` tras vocal. */
function terminaComoLlana(letras: readonly string[]): boolean {
  const ultima = letras.at(-1) ?? '';
  if (VOCALES_SIN_TILDE.has(ultima) || ultima === 'n') return true;
  return ultima === 's' && VOCALES.has(letras.at(-2) ?? '');
}

function tonicaPorReglas(letras: readonly string[], silabas: readonly SilabaCruda[]): number {
  const conTilde = silabas.findIndex((silaba) => silaba.conTilde);
  if (conTilde >= 0) return conTilde;
  if (silabas.length === 1) return 0;
  return terminaComoLlana(letras) ? silabas.length - 2 : silabas.length - 1;
}

function esAdverbioEnMente(palabra: string, totalDeSilabas: number): boolean {
  return (
    palabra.endsWith(TERMINACION_ADVERBIAL) &&
    totalDeSilabas >= MINIMO_DE_SILABAS_DE_ADVERBIO &&
    !NO_ADVERBIOS.has(palabra)
  );
}

/**
 * Índices de las sílabas tónicas de una palabra aislada, sin considerar si la
 * palabra es átona dentro del verso.
 */
export function indicesTonicos(
  letras: readonly string[],
  silabas: readonly SilabaCruda[],
): number[] {
  const total = silabas.length;
  if (total === 0) return [];

  if (esAdverbioEnMente(letras.join(''), total)) {
    const silabasDeLaBase = total - SILABAS_DE_LA_TERMINACION;
    const base = tonicaPorReglas(
      letras.slice(0, -TERMINACION_ADVERBIAL.length),
      silabas.slice(0, silabasDeLaBase),
    );
    return [base, silabasDeLaBase];
  }

  return [tonicaPorReglas(letras, silabas)];
}
