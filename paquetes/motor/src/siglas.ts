import type { SilabaPronunciada } from './diccionarios';
import { pronunciarEnEspanol, type Pronunciacion } from './palabra';
import { PERFILES } from './perfiles';
import { segmentar, type Segmento } from './segmentos';
import { esGrupoInseparable } from './silabeo';
import type { PerfilFonetico, Vocal } from './tipos';

const MINIMO_DE_LETRAS = 2;
const MAXIMO_DE_LETRAS = 5;

function letraInglesa(fonemas: string, nucleo: Vocal): SilabaPronunciada {
  return { fonemas, nucleo, tonica: true, letras: 1 };
}

/** Siglas que se leen en inglés, letra por letra. */
const SIGLAS_EN_INGLES: ReadonlyMap<string, readonly SilabaPronunciada[]> = new Map([
  ['MC', [letraInglesa('em', 'e'), letraInglesa('si', 'i')]],
  ['DJ', [letraInglesa('di', 'i'), letraInglesa('yei', 'e')]],
  ['OG', [letraInglesa('ou', 'o'), letraInglesa('yi', 'i')]],
  ['VIP', [letraInglesa('bi', 'i'), letraInglesa('ai', 'a'), letraInglesa('pi', 'i')]],
  ['LA', [letraInglesa('el', 'e'), letraInglesa('ei', 'e')]],
  ['NY', [letraInglesa('en', 'e'), letraInglesa('uai', 'a')]],
]);

/** Nombres de las letras en español; el de la «w» son dos palabras. */
const NOMBRES_DE_LETRAS: Readonly<Record<string, string>> = {
  a: 'a',
  b: 'be',
  c: 'ce',
  d: 'de',
  e: 'e',
  f: 'efe',
  g: 'ge',
  h: 'hache',
  i: 'i',
  j: 'jota',
  k: 'ka',
  l: 'ele',
  m: 'eme',
  n: 'ene',
  ñ: 'eñe',
  o: 'o',
  p: 'pe',
  q: 'cu',
  r: 'erre',
  s: 'ese',
  t: 'te',
  u: 'u',
  v: 'uve',
  w: 'uve doble',
  x: 'equis',
  y: 'ye',
  z: 'zeta',
  á: 'a',
  é: 'e',
  í: 'i',
  ó: 'o',
  ú: 'u',
  ü: 'u',
};

export function silabasDeSiglaInglesa(texto: string): readonly SilabaPronunciada[] | undefined {
  return SIGLAS_EN_INGLES.get(texto);
}

export function estaEnMayusculas(texto: string): boolean {
  return texto === texto.toUpperCase() && texto !== texto.toLowerCase();
}

/** Mayúsculas de dos a cinco letras, todas con nombre en español. */
export function tieneFormaDeSigla(texto: string, letras: readonly string[]): boolean {
  if (letras.length < MINIMO_DE_LETRAS || letras.length > MAXIMO_DE_LETRAS) return false;
  return estaEnMayusculas(texto) && letras.every((letra) => letra in NOMBRES_DE_LETRAS);
}

function esFinalPosible(consonantes: readonly Segmento[], palabraTerminaAqui: boolean): boolean {
  if (consonantes.length <= 1) return true;
  // Dentro de la palabra se admite «s» tras otra consonante: ins-tar.
  return !palabraTerminaAqui && consonantes.length === 2 && consonantes[1]?.fonema === 's';
}

/** Quita del grupo las consonantes que abren la sílaba siguiente. */
function sinInicioDeSilaba(consonantes: readonly Segmento[]): readonly Segmento[] {
  const abrenDos = esGrupoInseparable(consonantes.at(-2), consonantes.at(-1));
  return consonantes.slice(0, abrenDos ? -2 : -1);
}

/** Indica si una sigla se puede leer como una palabra del español (ONU, OVNI). */
function esSilabeable(letras: readonly string[]): boolean {
  // Ninguna palabra española termina en «h»: VIH se deletrea.
  if (letras.at(-1) === 'h') return false;

  const segmentos = segmentar(letras, PERFILES.latino);
  const vocales = segmentos.flatMap((segmento, indice) => (segmento.esVocal ? [indice] : []));
  const primera = vocales[0];
  const ultima = vocales.at(-1);
  if (primera === undefined || ultima === undefined) return false;

  if (sinInicioDeSilaba(segmentos.slice(0, primera)).length > 0) return false;
  if (!esFinalPosible(segmentos.slice(ultima + 1), true)) return false;
  return vocales.every((vocal, posicion) => {
    const siguiente = vocales[posicion + 1];
    if (siguiente === undefined) return true;
    return esFinalPosible(sinInicioDeSilaba(segmentos.slice(vocal + 1, siguiente)), false);
  });
}

/**
 * Lee cada letra por su nombre. La primera sílaba del nombre cubre la letra; las
 * demás quedan con un rango vacío justo después.
 */
function deletrear(letras: readonly string[], perfil: PerfilFonetico): Pronunciacion {
  const deletreo: Pronunciacion = { silabas: [], tonicas: [] };

  letras.forEach((letra, posicion) => {
    let esPrimera = true;
    for (const palabra of (NOMBRES_DE_LETRAS[letra] ?? '').split(' ')) {
      const { silabas, tonicas } = pronunciarEnEspanol(Array.from(palabra), perfil);
      const previas = deletreo.silabas.length;
      for (const silaba of silabas) {
        const desde = esPrimera ? posicion : posicion + 1;
        deletreo.silabas.push({ ...silaba, desde, hasta: posicion + 1 });
        esPrimera = false;
      }
      deletreo.tonicas.push(...tonicas.map((tonica) => previas + tonica));
    }
  });

  return deletreo;
}

/** Lee una sigla como palabra del español o, si no se puede, letra por letra. */
export function pronunciarSigla(letras: readonly string[], perfil: PerfilFonetico): Pronunciacion {
  return esSilabeable(letras) ? pronunciarEnEspanol(letras, perfil) : deletrear(letras, perfil);
}
