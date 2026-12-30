import { agruparParejas, type Trozo } from './agrupacion';
import type { PalabrasDeVerso } from './ecos';
import type { CalcoSonoro } from './tipos';

/** Sonidos seguidos que deben coincidir. Con 4 entran «besa» y «ojos». */
const MINIMO_DE_SONIDOS = 4;
/** Sílabas que el sonido común debe tocar de cada lado. */
const MINIMO_DE_SILABAS = 2;
/** Sonidos de una sílaba final a medias para que también se marque. */
const MINIMO_DE_ARRANQUE = 2;

/** Los sonidos de un verso en una sola tira, sin espacios, con lo que se sabe de cada uno. */
interface Tira {
  readonly verso: number;
  readonly sonidos: string;
  /** Sílaba de cada sonido. */
  readonly silabaDe: readonly number[];
  /** Palabra de cada sonido. */
  readonly palabraDe: readonly number[];
  /** Posición del núcleo de cada sílaba dentro de la tira. */
  readonly nucleos: readonly number[];
  readonly tonicas: readonly boolean[];
  /** Rango de cada sílaba en el texto completo. */
  readonly rangos: readonly (readonly [inicio: number, fin: number])[];
}

interface Coincidencia {
  readonly enA: number;
  readonly enB: number;
  readonly largo: number;
}

interface TrozoDeCalco extends Trozo {
  readonly inicio: number;
  readonly fin: number;
  readonly sonido: string;
}

/** El núcleo es la vocal abierta de la sílaba o, si no tiene, su última cerrada. */
function posicionDelNucleo(fonemas: string, nucleo: string): number {
  return nucleo === 'i' || nucleo === 'u' ? fonemas.lastIndexOf(nucleo) : fonemas.indexOf(nucleo);
}

function tiraDe({ palabras, desplazamiento }: PalabrasDeVerso, verso: number): Tira {
  let sonidos = '';
  const silabaDe: number[] = [];
  const palabraDe: number[] = [];
  const nucleos: number[] = [];
  const tonicas: boolean[] = [];
  const rangos: [number, number][] = [];

  palabras.forEach((palabra, indiceDePalabra) => {
    for (const { fonemas, nucleo, tonica, inicio, fin } of palabra.silabas) {
      nucleos.push(sonidos.length + Math.max(0, posicionDelNucleo(fonemas, nucleo)));
      for (let veces = 0; veces < fonemas.length; veces += 1) {
        silabaDe.push(rangos.length);
        palabraDe.push(indiceDePalabra);
      }
      tonicas.push(tonica);
      rangos.push([inicio + desplazamiento, fin + desplazamiento]);
      sonidos += fonemas;
    }
  });

  return { verso, sonidos, silabaDe, palabraDe, nucleos, tonicas, rangos };
}

/**
 * Tramos de sonidos iguales que no se pueden alargar hacia la derecha. Dentro de una
 * misma tira solo cuenta un tramo con otro posterior que no lo pise.
 */
function coincidenciasEntre(a: Tira, b: Tira): Coincidencia[] {
  const mismaTira = a === b;
  const coincidencias: Coincidencia[] = [];
  // Largo del tramo común que termina en cada sonido de `b`, para el sonido anterior de `a`.
  let previa = new Uint16Array(b.sonidos.length + 1);

  for (let finA = 1; finA <= a.sonidos.length; finA += 1) {
    const actual = new Uint16Array(b.sonidos.length + 1);
    for (let finB = mismaTira ? finA + 1 : 1; finB <= b.sonidos.length; finB += 1) {
      if (a.sonidos[finA - 1] !== b.sonidos[finB - 1]) continue;
      const seguido = (previa[finB - 1] ?? 0) + 1;
      actual[finB] = seguido;
      if (a.sonidos[finA] !== undefined && a.sonidos[finA] === b.sonidos[finB]) continue;
      const largo = mismaTira ? Math.min(seguido, finB - finA) : seguido;
      if (largo >= MINIMO_DE_SONIDOS) {
        coincidencias.push({ enA: finA - largo, enB: finB - largo, largo });
      }
    }
    previa = actual;
  }

  return coincidencias;
}

function empiezaSilaba({ silabaDe }: Tira, posicion: number): boolean {
  return posicion === 0 || silabaDe[posicion] !== silabaDe[posicion - 1];
}

/** Posiciones, contadas desde `desde`, donde termina una palabra entera que empezó dentro. */
function palabrasEnteras({ palabraDe }: Tira, desde: number, largo: number): Set<string> {
  const enteras = new Set<string>();
  let inicio: number | null = null;
  for (let paso = 0; paso < largo; paso += 1) {
    const posicion = desde + paso;
    if (posicion === 0 || palabraDe[posicion] !== palabraDe[posicion - 1]) inicio = paso;
    const termina = palabraDe[posicion] !== palabraDe[posicion + 1];
    if (termina && inicio !== null) enteras.add(`${inicio}-${paso}`);
  }
  return enteras;
}

/**
 * Las sílabas de la tira cuyo núcleo cae dentro del tramo. Si el tramo sigue con el
 * arranque de la sílaba siguiente, también entra: el «di» de «comedias» ante «comedí».
 */
function trozoDe(tira: Tira, desde: number, largo: number): TrozoDeCalco | null {
  const hasta = desde + largo;
  const tocadas = tira.nucleos.flatMap((nucleo, silaba) =>
    nucleo >= desde && nucleo < hasta ? [silaba] : [],
  );
  const primera = tocadas[0];
  let ultima = tocadas.at(-1);
  if (primera === undefined || ultima === undefined || tocadas.length < MINIMO_DE_SILABAS) {
    return null;
  }
  const sobrantes = tira.silabaDe.slice(desde, hasta).filter((silaba) => silaba > (ultima ?? 0));
  if (sobrantes.length >= MINIMO_DE_ARRANQUE) ultima += 1;
  // Sin una tónica el sonido no se oye: son partículas, como «para» en «ampara».
  if (!tocadas.some((silaba) => tira.tonicas[silaba])) return null;
  return {
    verso: tira.verso,
    primera,
    ultima,
    inicio: tira.rangos[primera]?.[0] ?? 0,
    fin: tira.rangos[ultima]?.[1] ?? 0,
    sonido: tira.sonidos.slice(desde, desde + largo),
  };
}

function terminaPalabra({ palabraDe }: Tira, posicion: number): boolean {
  return palabraDe[posicion] !== palabraDe[posicion + 1];
}

function empiezaPalabra({ palabraDe }: Tira, posicion: number): boolean {
  return posicion === 0 || palabraDe[posicion] !== palabraDe[posicion - 1];
}

function calcoDe(a: Tira, b: Tira, hallada: Coincidencia): [TrozoDeCalco, TrozoDeCalco] | null {
  let { enA, enB, largo } = hallada;
  // El tramo arranca donde empieza una sílaba de alguno de los dos lados.
  while (largo > 0 && !empiezaSilaba(a, enA) && !empiezaSilaba(b, enB)) {
    enA += 1;
    enB += 1;
    largo -= 1;
  }
  if (largo < MINIMO_DE_SONIDOS) return null;

  // Una palabra repetida en el mismo lugar del tramo es repetición, no juego.
  const enterasDeB = palabrasEnteras(b, enB, largo);
  for (const entera of palabrasEnteras(a, enA, largo)) {
    if (enterasDeB.has(entera)) return null;
  }

  // Dos palabras que solo comparten el final ya riman. Sí cuenta la palabra entera
  // que aparece al final de otra: «ojos» en «enojos».
  const ultimoDeA = enA + largo - 1;
  const ultimoDeB = enB + largo - 1;
  const terminanJuntas = terminaPalabra(a, ultimoDeA) && terminaPalabra(b, ultimoDeB);
  if (terminanJuntas && !empiezaPalabra(a, enA) && !empiezaPalabra(b, enB)) return null;

  const trozoDeA = trozoDe(a, enA, largo);
  const trozoDeB = trozoDe(b, enB, largo);
  return trozoDeA !== null && trozoDeB !== null ? [trozoDeA, trozoDeB] : null;
}

/**
 * Detecta los calcos de sonido: el mismo tramo de sonidos en dos lugares cercanos, sin
 * mirar los espacios ni el acento. Cubre el calambur («medio» / «me dio»), el sonido
 * que reaparece dentro de otra palabra («atravesar» / «besado») y el acento corrido
 * («hábitat» / «habitar»). Devuelve los de cada verso, en orden y sin solaparse.
 */
export function detectarCalcos(versos: readonly PalabrasDeVerso[]): CalcoSonoro[][] {
  const tiras = versos.map(tiraDe).filter(({ sonidos }) => sonidos.length > 0);
  const parejas: [TrozoDeCalco, TrozoDeCalco][] = [];

  tiras.forEach((tira, orden) => {
    for (const otra of [tira, tiras[orden + 1]]) {
      if (otra === undefined) continue;
      for (const hallada of coincidenciasEntre(tira, otra)) {
        const pareja = calcoDe(tira, otra, hallada);
        if (pareja !== null) parejas.push(pareja);
      }
    }
  });

  // Los tramos más largos eligen primero.
  parejas.sort(([una], [otra]) => otra.sonido.length - una.sonido.length);

  return agruparParejas(versos.length, parejas).map((agrupados) =>
    agrupados.map(
      ({ trozo, id }): CalcoSonoro => ({
        idCalco: id,
        sonido: trozo.sonido,
        inicio: trozo.inicio,
        fin: trozo.fin,
      }),
    ),
  );
}
