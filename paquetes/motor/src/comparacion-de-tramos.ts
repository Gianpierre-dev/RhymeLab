import type { Silaba, Tolerancia, Vocal } from './tipos';
import type { OrigenDeSilaba } from './verso';

/** Un verso con sílabas, preparado para buscar rimas. */
export interface VersoDeRima {
  /** Posición entre los versos con sílabas; mide la distancia entre versos. */
  readonly orden: number;
  readonly silabas: readonly Silaba[];
  readonly origenes: readonly OrigenDeSilaba[];
  /** Índice de su última sílaba tónica, o -1. */
  readonly ultimaTonica: number;
}

/**
 * Dos versos alineados: la sílaba `i` de `a` frente a la `i + desfase` de `b`. Si
 * son el mismo verso, el desfase es positivo.
 */
export interface Alineacion {
  readonly a: VersoDeRima;
  readonly b: VersoDeRima;
  readonly desfase: number;
}

/** Dos tramos que riman. Sus posiciones son índices de sílaba en `a`. */
export interface ParDeTramos extends Alineacion {
  readonly inicio: number;
  /** Exclusivo. */
  readonly fin: number;
  /** Mismas vocales y mismo patrón de tónicas. */
  readonly exacta: boolean;
}

/** `comodin`: átonas distintas; la tolerancia flexible admite una por tramo. */
type Comparacion = 'iguales' | 'comodin' | 'distintas';

/** Dónde puede terminar un tramo, y si hasta ahí hay una átona distinta. */
interface ExtremoDerecho {
  readonly fin: number;
  readonly conComodin: boolean;
}

/** Inicio más lejano de un tramo, sin ninguna átona distinta y con una. */
interface ExtremosIzquierdos {
  readonly sinComodin: number;
  readonly conComodin: number | null;
}

const MINIMO_CON_COMODIN = 4;
const DISTANCIA_CERCANA = 4;
const MINIMO_A_DISTANCIA = 3;
const NASAL_O_SIBILANTE_FINAL = /[sn]+$/;
const CONSONANTE = /[^aeiou]/;

/** Clase de una vocal átona con tolerancia flexible: `e` = `i`, `o` = `u`. */
export function claseDeAtona(vocal: Vocal): Vocal {
  if (vocal === 'e') return 'i';
  return vocal === 'o' ? 'u' : vocal;
}

function comparar({ a, b, desfase }: Alineacion, i: number, tolerancia: Tolerancia): Comparacion {
  const una = a.silabas[i];
  const otra = b.silabas[i + desfase];
  if (una === undefined || otra === undefined) return 'distintas';

  const mismaVocal = una.nucleo === otra.nucleo;
  if (tolerancia === 'estricta') {
    return mismaVocal && una.tonica === otra.tonica ? 'iguales' : 'distintas';
  }
  if (mismaVocal) return 'iguales';
  if (una.tonica || otra.tonica) return 'distintas';
  return claseDeAtona(una.nucleo) === claseDeAtona(otra.nucleo) ? 'iguales' : 'comodin';
}

export function sonAmbasTonicas({ a, b, desfase }: Alineacion, i: number): boolean {
  return a.silabas[i]?.tonica === true && b.silabas[i + desfase]?.tonica === true;
}

function hayAlgunaTonica({ a, b, desfase }: Alineacion, i: number): boolean {
  return a.silabas[i]?.tonica === true || b.silabas[i + desfase]?.tonica === true;
}

/**
 * Fin de la palabra que contiene la sílaba `i`, o `null` si no termina a la vez en
 * los dos versos.
 */
function finDePalabra({ a, b, desfase }: Alineacion, i: number): number | null {
  const restantes = a.origenes[i]?.restantes;
  if (restantes === undefined || restantes !== b.origenes[i + desfase]?.restantes) return null;
  return i + restantes + 1;
}

/**
 * Finales posibles de un tramo que incluye la semilla, del más cercano al más
 * lejano. Cada uno es el final de la palabra a la que pertenece, en los dos versos,
 * la última tónica del tramo. La semilla va de la tónica al final de su palabra y
 * no admite átonas distintas.
 */
function extenderDerecha(
  alineacion: Alineacion,
  semilla: number,
  hasta: number,
  tolerancia: Tolerancia,
): ExtremoDerecho[] {
  const finDeSemilla = finDePalabra(alineacion, semilla);
  if (finDeSemilla === null || finDeSemilla > hasta) return [];

  const extremos: ExtremoDerecho[] = [];
  let conComodin = false;
  let finValido: number | null = null;

  for (let i = semilla; i < hasta; i += 1) {
    const comparacion = comparar(alineacion, i, tolerancia);
    if (comparacion === 'distintas') break;
    if (comparacion === 'comodin') {
      if (conComodin || i < finDeSemilla) break;
      conComodin = true;
      continue;
    }
    if (hayAlgunaTonica(alineacion, i)) {
      finValido = sonAmbasTonicas(alineacion, i) ? finDePalabra(alineacion, i) : null;
    }
    if (i + 1 === finValido) extremos.push({ fin: finValido, conComodin });
  }

  // Si la semilla no coincide entera, no hay rima desde ella.
  return extremos.filter(({ fin }) => fin >= finDeSemilla);
}

function extenderIzquierda(
  alineacion: Alineacion,
  semilla: number,
  desde: number,
  tolerancia: Tolerancia,
): ExtremosIzquierdos {
  let sinComodin = semilla;
  let conComodin: number | null = null;
  let huboComodin = false;

  for (let i = semilla - 1; i >= desde; i -= 1) {
    const comparacion = comparar(alineacion, i, tolerancia);
    if (comparacion === 'distintas') break;
    if (comparacion === 'comodin') {
      if (huboComodin) break;
      huboComodin = true;
    } else if (huboComodin) conComodin = i;
    else sinComodin = i;
  }

  return { sinComodin, conComodin };
}

function esExacta(alineacion: Alineacion, inicio: number, fin: number): boolean {
  for (let i = inicio; i < fin; i += 1) {
    if (comparar(alineacion, i, 'estricta') !== 'iguales') return false;
  }
  return true;
}

/** Indica si alguna tónica de los dos tramos pertenece a palabras distintas. */
function hayPalabrasDistintas(alineacion: Alineacion, inicio: number, fin: number): boolean {
  const { a, b, desfase } = alineacion;
  for (let i = inicio; i < fin; i += 1) {
    if (!sonAmbasTonicas(alineacion, i)) continue;
    if (a.origenes[i]?.forma !== b.origenes[i + desfase]?.forma) return true;
  }
  return false;
}

/** Indica si el tramo llega al final del verso e incluye su última tónica. */
export function esTramoFinal(verso: VersoDeRima, inicio: number, fin: number): boolean {
  return fin === verso.silabas.length && verso.ultimaTonica >= inicio;
}

/** Las sílabas añadidas al deletrear una sigla no cubren ninguna letra. */
function cubreTexto(verso: VersoDeRima, inicio: number, fin: number): boolean {
  return (verso.silabas[inicio]?.inicio ?? 0) < (verso.silabas[fin - 1]?.fin ?? 0);
}

/**
 * Indica si dos sílabas tónicas finales suenan igual desde su vocal, con al menos
 * una consonante en común: «or» sí, «o» no.
 */
function compartenVocalYConsonante(
  { a, b, desfase }: Alineacion,
  i: number,
  tolerancia: Tolerancia,
): boolean {
  const coinciden = (comparada: Tolerancia) => {
    const sonido = sonidoDeRima(a, i, i + 1, comparada);
    const otro = sonidoDeRima(b, i + desfase, i + desfase + 1, comparada);
    return sonido === otro && CONSONANTE.test(sonido);
  };
  // La flexible ignora la «s» y la «n» finales, que sí cuentan si están en las dos.
  return coinciden('estricta') || (tolerancia === 'flexible' && coinciden('flexible'));
}

/**
 * Comprueba las reglas que dependen del par completo. Su largo se mide desde la
 * primera tónica común: las átonas anteriores no cuentan para el mínimo.
 */
function esRimaValida(
  alineacion: Alineacion,
  inicio: number,
  fin: number,
  tolerancia: Tolerancia,
): boolean {
  const { a, b, desfase } = alineacion;
  if (!hayPalabrasDistintas(alineacion, inicio, fin)) return false;
  if (!cubreTexto(a, inicio, fin) || !cubreTexto(b, inicio + desfase, fin + desfase)) return false;

  let primeraTonica = inicio;
  while (primeraTonica < fin && !sonAmbasTonicas(alineacion, primeraTonica)) primeraTonica += 1;
  const largo = fin - primeraTonica;
  if (largo >= MINIMO_A_DISTANCIA) return true;
  if (esTramoFinal(a, inicio, fin) && esTramoFinal(b, inicio + desfase, fin + desfase)) return true;
  if (Math.abs(b.orden - a.orden) > DISTANCIA_CERCANA) return false;
  return largo > 1 || compartenVocalYConsonante(alineacion, primeraTonica, tolerancia);
}

/**
 * El par de tramos más largo que rima e incluye la semilla, dentro de
 * `[desde, hasta)`. La semilla va desde una sílaba tónica de los dos versos hasta
 * el final de su palabra.
 */
export function buscarParMasLargo(
  alineacion: Alineacion,
  semilla: number,
  desde: number,
  hasta: number,
  tolerancia: Tolerancia,
): ParDeTramos | null {
  // En un mismo verso, los dos tramos no pueden pisarse.
  const maximo = alineacion.a === alineacion.b ? alineacion.desfase : Infinity;
  const extremos = extenderDerecha(
    alineacion,
    semilla,
    Math.min(hasta, semilla + maximo),
    tolerancia,
  );

  const candidatos = extremos.flatMap(({ fin, conComodin }) => {
    const limite = Math.max(desde, fin - maximo);
    const izquierda = extenderIzquierda(alineacion, semilla, limite, tolerancia);
    const propios = [{ inicio: izquierda.sinComodin, fin, conComodin }];
    if (!conComodin && izquierda.conComodin !== null) {
      propios.push({ inicio: izquierda.conComodin, fin, conComodin: true });
    }
    return propios.filter(
      (propio) => !propio.conComodin || propio.fin - propio.inicio >= MINIMO_CON_COMODIN,
    );
  });

  // Primero el más largo; después, sin átonas distintas; después, el que termina
  // más cerca del final.
  candidatos.sort(
    (uno, otro) =>
      otro.fin - otro.inicio - (uno.fin - uno.inicio) ||
      Number(uno.conComodin) - Number(otro.conComodin) ||
      otro.fin - uno.fin,
  );
  const mejor = candidatos.find(({ inicio, fin }) =>
    esRimaValida(alineacion, inicio, fin, tolerancia),
  );
  if (mejor === undefined) return null;
  const { inicio, fin } = mejor;
  return { ...alineacion, inicio, fin, exacta: esExacta(alineacion, inicio, fin) };
}

/**
 * Indica si antes de la semilla, sin pasar de `desde`, hay otra que da el mismo
 * par porque todo lo que las separa coincide.
 */
export function haySemillaAnterior(
  alineacion: Alineacion,
  semilla: number,
  desde: number,
  tolerancia: Tolerancia,
): boolean {
  // En un mismo verso, el largo máximo hace que cada semilla dé un par distinto.
  if (alineacion.a === alineacion.b) return false;
  for (let i = semilla - 1; i >= desde; i -= 1) {
    if (comparar(alineacion, i, tolerancia) !== 'iguales') return false;
    if (sonAmbasTonicas(alineacion, i) && finDePalabra(alineacion, i) !== null) return true;
  }
  return false;
}

/** Sonidos desde la primera vocal tónica del tramo, o desde su primera vocal. */
export function sonidoDeRima(
  verso: VersoDeRima,
  inicio: number,
  fin: number,
  tolerancia: Tolerancia,
): string {
  const silabas = verso.silabas.slice(inicio, fin);
  const primera = Math.max(
    silabas.findIndex(({ tonica }) => tonica),
    0,
  );
  const [cabeza, ...resto] = silabas.slice(primera);
  if (cabeza === undefined) return '';

  // En «iu» y «ui» el núcleo es la segunda vocal.
  const { fonemas, nucleo } = cabeza;
  const esCerrada = nucleo === 'i' || nucleo === 'u';
  const posicion = esCerrada ? fonemas.lastIndexOf(nucleo) : fonemas.indexOf(nucleo);
  const sonido = fonemas.slice(posicion) + resto.map((silaba) => silaba.fonemas).join('');
  return tolerancia === 'flexible' ? sonido.replace(NASAL_O_SIBILANTE_FINAL, '') : sonido;
}

/** Indica si un tramo coincide, vocal por vocal, con el final de otro no más corto. */
export function coincideConElFinal(
  corto: { verso: VersoDeRima; inicio: number; fin: number },
  largo: { verso: VersoDeRima; inicio: number; fin: number },
): boolean {
  if (corto.fin - corto.inicio > largo.fin - largo.inicio) return false;
  const alineacion = { a: corto.verso, b: largo.verso, desfase: largo.fin - corto.fin };
  const tieneTonica = corto.verso.silabas
    .slice(corto.inicio, corto.fin)
    .some(({ tonica }) => tonica);
  return tieneTonica && esExacta(alineacion, corto.inicio, corto.fin);
}
