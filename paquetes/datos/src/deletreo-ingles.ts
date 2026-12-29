import type { Tramo } from './alineacion';
import type { FonemaArpabet } from './arpabet';

/** Nombres de las letras en inglés. La «w» no está: sus tres sílabas no caben en una letra. */
const NOMBRES_DE_LETRAS: Readonly<Record<string, string>> = {
  a: 'EY',
  b: 'B IY',
  c: 'S IY',
  d: 'D IY',
  e: 'IY',
  f: 'EH F',
  g: 'JH IY',
  h: 'EY CH',
  i: 'AY',
  j: 'JH EY',
  k: 'K EY',
  l: 'EH L',
  m: 'EH M',
  n: 'EH N',
  o: 'OW',
  p: 'P IY',
  q: 'K Y UW',
  r: 'AA R',
  s: 'EH S',
  t: 'T IY',
  u: 'Y UW',
  v: 'V IY',
  x: 'EH K S',
  y: 'W AY',
  z: 'Z IY',
};

const MARCA_DE_PLURAL_O_POSESIVO = /'?s$/;

function deletrear(letras: string, simbolos: string): Tramo[] | null {
  const tramos: Tramo[] = [];
  const sonidos = simbolos.split(' ');
  let primerFonema = 0;

  for (const [indice, letra] of Array.from(letras).entries()) {
    const nombre = NOMBRES_DE_LETRAS[letra]?.split(' ');
    if (nombre === undefined) return null;
    const coincide = nombre.every((sonido, i) => sonidos[primerFonema + i] === sonido);
    if (!coincide) return null;
    tramos.push({
      desde: indice,
      hasta: indice + 1,
      primerFonema,
      cantidadFonemas: nombre.length,
    });
    primerFonema += nombre.length;
  }

  return primerFonema === sonidos.length ? tramos : null;
}

/** Reparte una sigla inglesa que se lee letra por letra (usa, tv, dj's). */
export function alinearDeletreo(
  palabra: string,
  fonemas: readonly FonemaArpabet[],
): Tramo[] | null {
  const simbolos = fonemas.map((fonema) => fonema.simbolo);
  const completa = deletrear(palabra, simbolos.join(' '));
  if (completa !== null) return completa;

  const terminacion = MARCA_DE_PLURAL_O_POSESIVO.exec(palabra)?.[0];
  const ultimo = simbolos.at(-1);
  if (terminacion === undefined || (ultimo !== 'Z' && ultimo !== 'S')) return null;

  const largoDeLaBase = palabra.length - terminacion.length;
  const base = deletrear(palabra.slice(0, largoDeLaBase), simbolos.slice(0, -1).join(' '));
  if (base === null) return null;
  return [
    ...base,
    {
      desde: largoDeLaBase,
      hasta: palabra.length,
      primerFonema: simbolos.length - 1,
      cantidadFonemas: 1,
    },
  ];
}
