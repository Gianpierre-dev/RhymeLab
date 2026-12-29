import { nucleoDeFonemas, type SilabaPronunciada } from '@rhymelab/motor';
import { alinear, type Tramo } from './alineacion';
import { adaptarFonema, leerFonema, type FonemaArpabet } from './arpabet';
import { alinearDeletreo } from './deletreo-ingles';

interface FonemaUbicado extends FonemaArpabet {
  readonly tramo: Tramo;
  readonly adaptado: string;
}

const VOCALES_TENSAS = new Set(['IY', 'EY', 'AY', 'OW', 'UW', 'AW', 'OY']);
const OCLUSIVAS_SORDAS = new Set(['P', 'T', 'K']);

/** Segunda consonante → primeras con las que puede abrir sílaba. */
const GRUPOS_INICIALES: Readonly<Record<string, ReadonlySet<string>>> = {
  R: new Set(['P', 'B', 'T', 'D', 'K', 'G', 'F', 'TH', 'SH']),
  L: new Set(['P', 'B', 'K', 'G', 'F']),
  W: new Set(['T', 'D', 'K', 'G', 'TH', 'HH']),
  Y: new Set(['P', 'B', 'K', 'G', 'F', 'V', 'M', 'HH']),
};
const SIGUEN_A_S = new Set(['P', 'T', 'K', 'M', 'N', 'L', 'W']);

/**
 * Costo de alineación por letra a partir del cual la escritura no explica el
 * sonido: por encima quedan casi solo abreviaturas (mr, feb, bmw).
 */
const COSTO_MAXIMO_POR_LETRA = 0.75;

function abreSilaba(grupo: readonly string[], admiteS: boolean): boolean {
  const [primera = '', segunda, tercera] = grupo;
  if (segunda === undefined) return primera !== 'NG';
  if (primera === 'S') {
    if (!admiteS || !SIGUEN_A_S.has(segunda)) return false;
    if (tercera === undefined) return true;
    return OCLUSIVAS_SORDAS.has(segunda) && abreSilaba(grupo.slice(1), false);
  }
  return tercera === undefined && GRUPOS_INICIALES[segunda]?.has(primera) === true;
}

/** Índice del fonema con el que empieza la sílaba de la vocal `siguiente`. */
function elegirCorte(
  fonemas: readonly FonemaUbicado[],
  anterior: number,
  siguiente: number,
): number {
  const vocalAnterior = fonemas[anterior]?.simbolo ?? '';
  const siguienteTonica = fonemas[siguiente]?.tonico === true;

  for (let corte = anterior + 1; corte < siguiente; corte += 1) {
    // «s» más consonante solo abre sílaba tónica: free-style, pero mis-ter.
    const trasConsonante = corte > anterior + 1;
    const admiteS = siguienteTonica && (trasConsonante || VOCALES_TENSAS.has(vocalAnterior));
    const grupo = fonemas.slice(corte, siguiente).map((fonema) => fonema.simbolo);
    if (abreSilaba(grupo, admiteS)) return corte;
  }
  return siguiente;
}

/** Mueve el corte para no partir una letra que escribe varios sonidos (`x`). */
function ajustarALetras(
  fonemas: readonly FonemaUbicado[],
  corte: number,
  anterior: number,
  siguiente: number,
): number {
  const tramo = fonemas[corte]?.tramo;
  if (tramo === undefined || fonemas[corte - 1]?.tramo !== tramo) return corte;

  const antes = tramo.primerFonema;
  const despues = tramo.primerFonema + tramo.cantidadFonemas;
  if (despues < siguiente || antes <= anterior) return despues;
  return antes;
}

function calcularCortes(fonemas: readonly FonemaUbicado[]): number[] {
  const vocales = fonemas.flatMap((fonema, indice) => (fonema.esVocal ? [indice] : []));
  return vocales.map((vocal, posicion) => {
    const anterior = vocales[posicion - 1];
    if (anterior === undefined) return 0;
    return ajustarALetras(fonemas, elegirCorte(fonemas, anterior, vocal), anterior, vocal);
  });
}

function ubicarFonemas(
  palabra: string,
  fonemas: readonly FonemaArpabet[],
  tramos: readonly Tramo[],
): FonemaUbicado[] {
  return tramos.flatMap((tramo) => {
    const letras = palabra.slice(tramo.desde, tramo.hasta);
    return fonemas
      .slice(tramo.primerFonema, tramo.primerFonema + tramo.cantidadFonemas)
      .map((fonema) => ({ ...fonema, tramo, adaptado: adaptarFonema(fonema, letras) }));
  });
}

/** Tramos de una palabra que se lee por su escritura o, si no, letra por letra. */
function buscarTramos(
  palabra: string,
  fonemas: readonly FonemaArpabet[],
): readonly Tramo[] | null {
  const alineacion = alinear(palabra, fonemas);
  const esCoherente =
    alineacion !== null && alineacion.costo <= COSTO_MAXIMO_POR_LETRA * palabra.length;
  return esCoherente ? alineacion.tramos : alinearDeletreo(palabra, fonemas);
}

/**
 * Sílabas de una palabra inglesa como las pronuncia un hablante de español, con
 * las letras que cubre cada una. Devuelve `null` si la escritura no se puede
 * repartir de forma coherente entre las sílabas.
 */
export function silabearIngles(
  palabra: string,
  pronunciacion: readonly string[],
): SilabaPronunciada[] | null {
  const leidos = pronunciacion.map(leerFonema);
  const tramos = buscarTramos(palabra, leidos);
  if (tramos === null) return null;

  const fonemas = ubicarFonemas(palabra, leidos, tramos);
  const cortes = calcularCortes(fonemas);
  if (cortes.length === 0) return null;

  const silabas: SilabaPronunciada[] = [];
  for (const [posicion, corte] of cortes.entries()) {
    const siguiente = cortes[posicion + 1] ?? fonemas.length;
    const propios = fonemas.slice(corte, siguiente);
    const desde = posicion === 0 ? 0 : (fonemas[corte]?.tramo.desde ?? palabra.length);
    const hasta = fonemas[siguiente]?.tramo.desde ?? palabra.length;
    const adaptados = propios.map((fonema) => fonema.adaptado).join('');
    const nucleo = nucleoDeFonemas(adaptados);
    if (nucleo === null || hasta <= desde) return null;

    silabas.push({
      fonemas: adaptados,
      nucleo,
      tonica: propios.some((fonema) => fonema.tonico),
      letras: hasta - desde,
    });
  }

  // Las palabras que CMU da sin acento (the, a) lo llevan al cerrar el verso.
  const [primera] = silabas;
  if (primera !== undefined && !silabas.some((silaba) => silaba.tonica)) {
    silabas[0] = { ...primera, tonica: true };
  }
  return silabas;
}
