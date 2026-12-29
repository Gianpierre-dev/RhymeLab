import {
  buscarParMasLargo,
  claseDeAtona,
  haySemillaAnterior,
  type ParDeTramos,
  type VersoDeRima,
} from './comparacion-de-tramos';
import type { Tolerancia } from './tipos';

/** Sílaba tónica desde la que se busca una rima. */
interface Semilla {
  readonly verso: VersoDeRima;
  readonly posicion: number;
}

/**
 * Clave que comparten las semillas que pueden rimar: sus vocales, de la tónica al
 * final de la palabra, y cuáles de ellas son tónicas.
 */
function claveDeSemilla(verso: VersoDeRima, posicion: number, tolerancia: Tolerancia): string {
  const fin = posicion + (verso.origenes[posicion]?.restantes ?? 0) + 1;
  let clave = verso.silabas[posicion]?.nucleo ?? '';
  for (const { nucleo, tonica } of verso.silabas.slice(posicion + 1, fin)) {
    if (tolerancia === 'flexible') clave += claseDeAtona(nucleo);
    else clave += tonica ? `${nucleo}'` : nucleo;
  }
  return clave;
}

function indexarSemillas(
  versos: readonly VersoDeRima[],
  tolerancia: Tolerancia,
): Map<string, Semilla[]> {
  const indice = new Map<string, Semilla[]>();

  for (const verso of versos) {
    verso.silabas.forEach((silaba, posicion) => {
      if (!silaba.tonica) return;
      const clave = claveDeSemilla(verso, posicion, tolerancia);
      const semillas = indice.get(clave);
      if (semillas === undefined) indice.set(clave, [{ verso, posicion }]);
      else semillas.push({ verso, posicion });
    });
  }

  return indice;
}

/** Extiende el par de semillas al máximo, salvo que otra anterior ya dé ese par. */
function extenderSemillas(
  primera: Semilla,
  segunda: Semilla,
  tolerancia: Tolerancia,
): ParDeTramos | null {
  const { verso: a, posicion } = primera;
  const { verso: b } = segunda;
  const alineacion = { a, b, desfase: segunda.posicion - posicion };
  const desde = Math.max(0, -alineacion.desfase);
  if (haySemillaAnterior(alineacion, posicion, desde, tolerancia)) return null;

  const hasta = Math.min(a.silabas.length, b.silabas.length - alineacion.desfase);
  return buscarParMasLargo(alineacion, posicion, desde, hasta, tolerancia);
}

/**
 * Busca los pares de tramos que riman, cada uno con su mayor largo posible. Solo
 * compara semillas con la misma clave y a una distancia de hasta `alcance` versos.
 */
export function buscarRimas(
  versos: readonly VersoDeRima[],
  tolerancia: Tolerancia,
  alcance: number,
): ParDeTramos[] {
  const pares: ParDeTramos[] = [];

  for (const semillas of indexarSemillas(versos, tolerancia).values()) {
    semillas.forEach((primera, indice) => {
      for (let i = indice + 1; i < semillas.length; i += 1) {
        const segunda = semillas[i];
        // Las semillas están en el orden de los versos.
        if (segunda === undefined || segunda.verso.orden - primera.verso.orden > alcance) break;
        const par = extenderSemillas(primera, segunda, tolerancia);
        if (par !== null) pares.push(par);
      }
    });
  }

  return pares;
}
