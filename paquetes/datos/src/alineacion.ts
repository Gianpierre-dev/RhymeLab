import type { FonemaArpabet } from './arpabet';

/** Un grupo de letras y los fonemas que escribe. */
export interface Tramo {
  /** Índice de la primera letra. */
  readonly desde: number;
  /** Índice final, exclusivo. */
  readonly hasta: number;
  /** Índice del primer fonema. */
  readonly primerFonema: number;
  readonly cantidadFonemas: number;
}

export interface Alineacion {
  readonly tramos: readonly Tramo[];
  readonly costo: number;
}

/**
 * Grafías habituales de cada sonido (o par de sonidos). Una grafía listada no
 * tiene costo; las demás se admiten con penalización o no se admiten.
 */
const GRAFIAS: Readonly<Record<string, string>> = {
  // vocales
  AA: 'a o ah aa ea e ho au ou',
  AE: 'a ai au ha',
  AH: 'a e i o u y ou oo ai ia io ea eo ie iou eou eu ui oe au ha hu',
  AO: 'o a au aw oa ou augh ough oo ho hau',
  AW: 'ou ow au ough hou',
  AY: 'i y ie igh ye ai ay ei uy eye eigh ig hi',
  EH: 'e ea a ai ie eo he hea u',
  ER: 'er ir ur or ar ear our re yr err urr irr eur ier r her hir',
  EY: 'a ai ay ei ey ea eigh aigh et ee e',
  IH: 'i y e ee ea ie ui u a ei hi ey',
  IY: 'e ee ea y ie i ei ey eo ae oe he',
  OW: 'o oa ow oe ou ough eau owe ew oh ho au eaux',
  OY: 'oi oy eu',
  UH: 'oo u ou o',
  UW: 'oo u ue ou o ew ui oe eu ough ieu ioux wo',
  // consonantes
  B: 'b bb',
  CH: 'ch tch t c cc cz',
  D: 'd dd ed ld',
  DH: 'th the',
  F: 'f ff ph gh pf',
  G: 'g gg gh gu gue',
  HH: 'h wh j x',
  JH: 'j g dg gg dj d dge ge gi',
  K: 'c k ck ch cc q qu cq kk kh que cqu cch',
  L: 'l ll',
  M: 'm mm mb mn lm gm',
  N: 'n nn kn gn pn mn',
  NG: 'ng n ngue',
  P: 'p pp',
  R: 'r rr wr rh rrh',
  S: 's ss c sc ps st z sch',
  SH: 'sh s ss ti ci si ssi ch sch sc ce xi',
  T: 't tt ed th bt pt ght dt cht',
  TH: 'th',
  V: 'v vv f w ph',
  W: 'w wh u o',
  Y: 'y i j e',
  Z: 'z zz s ss x cz ts',
  ZH: 's si g ge j zi z ti',
  // pares que comparten letra
  'K S': 'x xc xs',
  'K SH': 'x xi xu',
  'G Z': 'x xh',
  'G ZH': 'x xu',
  'K W': 'qu cqu',
  'T S': 'z zz tz c',
  'Y UW': 'u ue eu ew eau ui iew ieu ewe hu',
  'Y UH': 'u eu',
  'Y ER': 'ur eur',
  'Y AH': 'u io ia',
  'W AH': 'o',
  'W AA': 'oi',
  'HH W': 'wh ju',
  'AH L': 'le l',
  'AH M': 'm',
  'AH N': 'n',
};

const COSTO_VOCAL_INUSUAL = 1.2;
const COSTO_CONSONANTE_INUSUAL = 3;
const COSTO_FONEMA_SIN_LETRA = 2.5;
const COSTO_NEUTRA_SIN_LETRA = 1.5;
const COSTO_LETRA_MUDA = 1.6;
const COSTO_VOCAL_MUDA = 1.1;
/** Letras que suelen ser mudas. */
const COSTOS_DE_MUDAS: Readonly<Record<string, number>> = {
  "'": 0,
  e: 0.3,
  h: 0.6,
  g: 0.9,
  t: 0.9,
  l: 0.9,
  b: 0.9,
  w: 0.8,
};

const MAXIMO_DE_LETRAS_POR_TRAMO = 4;
const MAXIMO_DE_FONEMAS_POR_TRAMO = 2;
const VOCALES_ESCRITAS = /^[aeiouy]{1,3}$/;
const VOCAL = /[aeiouy]/;

const GRAFIAS_POR_SONIDO: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  Object.entries(GRAFIAS).map(([sonido, grafias]) => [sonido, new Set(grafias.split(' '))]),
);

function costoDeMuda(letra: string): number {
  return COSTOS_DE_MUDAS[letra] ?? (VOCAL.test(letra) ? COSTO_VOCAL_MUDA : COSTO_LETRA_MUDA);
}

function costoDeUnFonema(letras: string, fonema: FonemaArpabet): number {
  if (letras === '') {
    const esNeutra = fonema.simbolo === 'AH' && !fonema.tonico;
    return esNeutra ? COSTO_NEUTRA_SIN_LETRA : COSTO_FONEMA_SIN_LETRA;
  }
  if (GRAFIAS_POR_SONIDO.get(fonema.simbolo)?.has(letras) === true) return 0;
  if (fonema.esVocal) return VOCALES_ESCRITAS.test(letras) ? COSTO_VOCAL_INUSUAL : Infinity;
  return letras.length === 1 && !VOCAL.test(letras) ? COSTO_CONSONANTE_INUSUAL : Infinity;
}

function costoDeTramo(letras: string, fonemas: readonly FonemaArpabet[]): number {
  const [primero, segundo] = fonemas;
  if (primero === undefined) return letras.length === 1 ? costoDeMuda(letras) : Infinity;
  if (segundo === undefined) return costoDeUnFonema(letras, primero);
  const par = `${primero.simbolo} ${segundo.simbolo}`;
  return GRAFIAS_POR_SONIDO.get(par)?.has(letras) === true ? 0.1 : Infinity;
}

interface Paso {
  readonly costo: number;
  readonly tramo: Tramo | null;
}

/**
 * Alinea las letras de una palabra con sus fonemas al menor costo, por
 * programación dinámica. Devuelve `null` si no hay forma de alinearlas.
 */
export function alinear(palabra: string, fonemas: readonly FonemaArpabet[]): Alineacion | null {
  const ancho = fonemas.length + 1;
  const pasos: Paso[] = Array.from({ length: (palabra.length + 1) * ancho }, () => ({
    costo: Infinity,
    tramo: null,
  }));
  pasos[0] = { costo: 0, tramo: null };

  for (let letra = 0; letra <= palabra.length; letra += 1) {
    for (let fonema = 0; fonema <= fonemas.length; fonema += 1) {
      const previo = pasos[letra * ancho + fonema];
      if (previo === undefined || previo.costo === Infinity) continue;

      const maximoLetras = Math.min(MAXIMO_DE_LETRAS_POR_TRAMO, palabra.length - letra);
      const maximoFonemas = Math.min(MAXIMO_DE_FONEMAS_POR_TRAMO, fonemas.length - fonema);
      for (let letras = 0; letras <= maximoLetras; letras += 1) {
        for (let cantidad = letras === 0 ? 1 : 0; cantidad <= maximoFonemas; cantidad += 1) {
          const costo =
            previo.costo +
            costoDeTramo(
              palabra.slice(letra, letra + letras),
              fonemas.slice(fonema, fonema + cantidad),
            );
          const destino = (letra + letras) * ancho + fonema + cantidad;
          if (costo >= (pasos[destino]?.costo ?? Infinity)) continue;
          pasos[destino] = {
            costo,
            tramo: {
              desde: letra,
              hasta: letra + letras,
              primerFonema: fonema,
              cantidadFonemas: cantidad,
            },
          };
        }
      }
    }
  }

  const costo = pasos.at(-1)?.costo ?? Infinity;
  if (costo === Infinity) return null;

  const tramos: Tramo[] = [];
  let tramo = pasos.at(-1)?.tramo ?? null;
  while (tramo !== null) {
    tramos.push(tramo);
    tramo = pasos[tramo.desde * ancho + tramo.primerFonema]?.tramo ?? null;
  }
  return { tramos: tramos.reverse(), costo };
}
