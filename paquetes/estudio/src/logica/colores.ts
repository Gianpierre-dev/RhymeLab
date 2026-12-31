import type { TramoRima } from '@rhymelab/motor';

/** Cuántos tokens `--color-grupo-N` define el tema. */
export const COLORES_DE_GRUPO = 12;

const LINEAS = ['abajo', 'ambas', 'arriba'] as const;

/** Versos de distancia hasta los que dos rimas del mismo color se ven juntas. */
const VERSOS_A_LA_VISTA = 6;

type Linea = (typeof LINEAS)[number];

export interface AspectoDeGrupo {
  /** Número del token de color, desde 1. */
  readonly color: number;
  /** Dónde va el trazo; solo cambia si dos rimas cercanas repiten color. */
  readonly linea: Linea;
}

interface Uso {
  readonly verso: number;
  readonly linea: Linea;
}

/** Los versos donde aparece cada rama, en el orden en que aparecen las ramas. */
function apariciones(tramosPorVerso: readonly (readonly TramoRima[])[]): Map<number, number[]> {
  const porRama = new Map<number, number[]>();
  tramosPorVerso.forEach((tramos, verso) => {
    for (const { idRama } of tramos.flatMap(({ partes }) => partes)) {
      const versos = porRama.get(idRama);
      if (versos === undefined) porRama.set(idRama, [verso]);
      else if (versos.at(-1) !== verso) versos.push(verso);
    }
  });
  return porRama;
}

/** Versos entre la rama y el uso más cercano del color. */
function separacion(versos: readonly number[], usos: readonly Uso[]): number {
  let minima = Infinity;
  for (const verso of versos) {
    for (const uso of usos) minima = Math.min(minima, Math.abs(verso - uso.verso));
  }
  return minima;
}

/** El primer trazo que no lleva ninguna rama del mismo color que esté a la vista. */
function lineaLibre(versos: readonly number[], usos: readonly Uso[]): Linea {
  const aLaVista = usos.filter((uso) =>
    versos.some((verso) => Math.abs(verso - uso.verso) < VERSOS_A_LA_VISTA),
  );
  const ocupadas = new Set(aLaVista.map(({ linea }) => linea));
  const libre = LINEAS.find((linea) => !ocupadas.has(linea));
  return libre ?? LINEAS[aLaVista.length % LINEAS.length] ?? 'abajo';
}

/**
 * Aspecto de cada rama de rima según dónde aparece; la rama principal de un grupo lleva el
 * número del grupo. Cada una toma el color cuyo uso más cercano queda más lejos de sus
 * versos, así dos que se ven juntas no comparten color mientras la paleta alcance, aunque
 * sus grupos abarquen toda la letra. Recibe los tramos de cada verso, en orden.
 */
export function aspectosDeGrupos(
  tramosPorVerso: readonly (readonly TramoRima[])[],
): ReadonlyMap<number, AspectoDeGrupo> {
  const aspectos = new Map<number, AspectoDeGrupo>();
  const usosPorColor = Array.from({ length: COLORES_DE_GRUPO }, (): Uso[] => []);

  for (const [idRama, versos] of apariciones(tramosPorVerso)) {
    let elegido = 0;
    let masLejana = -1;
    usosPorColor.forEach((usos, color) => {
      const distancia = separacion(versos, usos);
      if (distancia > masLejana) {
        masLejana = distancia;
        elegido = color;
      }
    });
    const usos = usosPorColor[elegido] ?? [];
    const linea = lineaLibre(versos, usos);
    for (const verso of versos) usos.push({ verso, linea });
    aspectos.set(idRama, { color: elegido + 1, linea });
  }
  return aspectos;
}
