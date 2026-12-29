import type { Segmento } from './segmentos';
import type { Vocal } from './tipos';

/** Sílaba de una palabra, con posiciones relativas a las letras de la palabra. */
export interface SilabaCruda {
  /** Índice de la primera letra que cubre. */
  desde: number;
  /** Índice final, exclusivo. */
  hasta: number;
  fonemas: string;
  nucleo: Vocal;
  conTilde: boolean;
  empiezaEnVocal: boolean;
  terminaEnVocal: boolean;
  /** Empieza con una vocal cerrada átona seguida de otra vocal (hie-, hue-). */
  inicioDeslizado: boolean;
  /** Termina en una `y` que cierra un diptongo (rey, muy). */
  finalConYDeslizada: boolean;
}

const PRIMERAS_DE_GRUPO_INSEPARABLE = new Set(['b', 'k', 'd', 'f', 'g', 'p', 't']);

function esDebil(segmento: Segmento): boolean {
  return segmento.cerrada && !segmento.conTilde;
}

/** Indica si `siguiente` continúa el núcleo que termina en `anterior`. */
function seUnen(anterior: Segmento, siguiente: Segmento, grupoTieneAbierta: boolean): boolean {
  // Una cerrada átona tras la abierta ya cerró el diptongo.
  if (grupoTieneAbierta && esDebil(anterior)) return false;
  if (!anterior.cerrada) return esDebil(siguiente);
  if (!siguiente.cerrada) return esDebil(anterior);
  return anterior.vocal !== siguiente.vocal;
}

/** Indica si una cerrada átona puede abrir un núcleo junto con `siguiente`. */
function puedeAbrirNucleo(debil: Segmento, siguiente: Segmento): boolean {
  return !siguiente.cerrada || debil.vocal !== siguiente.vocal;
}

/** Agrupa los índices de las vocales en núcleos silábicos. */
function agruparVocales(segmentos: readonly Segmento[]): number[][] {
  const grupos: number[][] = [];
  let actual: number[] = [];

  segmentos.forEach((segmento, indice) => {
    if (!segmento.esVocal) return;

    const indiceAnterior = actual.at(-1);
    if (indiceAnterior === undefined) {
      actual = [indice];
      return;
    }

    const anterior = segmentos[indiceAnterior];
    if (indiceAnterior !== indice - 1 || anterior === undefined) {
      grupos.push(actual);
      actual = [indice];
      return;
    }

    const tieneAbierta = actual.some((i) => segmentos[i]?.cerrada === false);
    if (seUnen(anterior, segmento, tieneAbierta)) {
      actual.push(indice);
      return;
    }

    // Cerrada átona entre dos núcleos: va con el segundo (a-hue-car, re-huir).
    const cierraDiptongo = actual.length >= 2 && tieneAbierta && esDebil(anterior);
    if (cierraDiptongo && puedeAbrirNucleo(anterior, segmento)) {
      actual.pop();
      grupos.push(actual);
      actual = [indiceAnterior, indice];
      return;
    }

    grupos.push(actual);
    actual = [indice];
  });

  if (actual.length > 0) grupos.push(actual);
  return grupos;
}

/** Indica si dos consonantes abren sílaba juntas (`bl`, `tr`). */
export function esGrupoInseparable(
  primera: Segmento | undefined,
  segunda: Segmento | undefined,
): boolean {
  if (primera === undefined || segunda === undefined) return false;
  if (primera.esVocal || segunda.esVocal) return false;
  if (segunda.fonema !== 'l' && segunda.fonema !== 'r') return false;
  if (primera.fonema === 'd' && segunda.fonema === 'l') return false;
  return PRIMERAS_DE_GRUPO_INSEPARABLE.has(primera.fonema);
}

function elegirNucleo(vocales: readonly Segmento[]): Segmento | undefined {
  return (
    vocales.find((vocal) => vocal.conTilde) ??
    vocales.find((vocal) => !vocal.cerrada) ??
    vocales.at(-1)
  );
}

function construirSilaba(
  segmentos: readonly Segmento[],
  inicio: number,
  fin: number,
  grupo: readonly number[],
): SilabaCruda | null {
  const propios = segmentos.slice(inicio, fin);
  const primero = propios[0];
  const ultimo = propios.at(-1);
  const vocales = grupo.flatMap((indice) => segmentos[indice] ?? []);
  const nucleo = elegirNucleo(vocales);
  if (primero === undefined || ultimo === undefined || nucleo?.vocal == null) return null;

  return {
    desde: primero.desde,
    hasta: ultimo.hasta,
    fonemas: propios.map((segmento) => segmento.fonema).join(''),
    nucleo: nucleo.vocal,
    conTilde: vocales.some((vocal) => vocal.conTilde),
    empiezaEnVocal: primero.esVocal,
    terminaEnVocal: ultimo.esVocal,
    inicioDeslizado: primero.esVocal && esDebil(primero) && vocales.length > 1,
    finalConYDeslizada: ultimo.esY && vocales.length > 1,
  };
}

/** Divide los sonidos de una palabra en sílabas. Sin vocales no hay sílabas. */
export function silabear(segmentos: readonly Segmento[]): SilabaCruda[] {
  const grupos = agruparVocales(segmentos);
  const silabas: SilabaCruda[] = [];
  let inicio = 0;

  grupos.forEach((grupo, posicion) => {
    const ultimaVocal = grupo.at(-1);
    const primeraDelSiguiente = grupos[posicion + 1]?.[0];
    if (ultimaVocal === undefined) return;

    let fin = segmentos.length;
    if (primeraDelSiguiente !== undefined) {
      const consonantes = primeraDelSiguiente - ultimaVocal - 1;
      const dosUltimasInseparables =
        consonantes >= 2 &&
        esGrupoInseparable(
          segmentos[primeraDelSiguiente - 2],
          segmentos[primeraDelSiguiente - 1],
        );
      const pasanALaSiguiente = consonantes === 0 ? 0 : dosUltimasInseparables ? 2 : 1;
      fin = primeraDelSiguiente - pasanALaSiguiente;
    }

    const silaba = construirSilaba(segmentos, inicio, fin, grupo);
    if (silaba !== null) silabas.push(silaba);
    inicio = fin;
  });

  return silabas;
}
