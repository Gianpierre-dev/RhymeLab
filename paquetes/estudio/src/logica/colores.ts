import type { TramoRima } from '@rhymelab/motor';

/** Cuántos tokens `--color-grupo-N` define el tema. */
export const COLORES_DE_GRUPO = 12;

const LINEAS = ['abajo', 'ambas', 'arriba'] as const;

export interface AspectoDeGrupo {
  /** Número del token de color, desde 1. */
  readonly color: number;
  /** Dónde va el trazo; solo cambia si coinciden más grupos que colores. */
  readonly linea: (typeof LINEAS)[number];
}

interface Extension {
  readonly idRama: number;
  readonly primero: number;
  ultimo: number;
}

/** Primer y último verso de cada rama, en el orden en que aparecen. */
function extensiones(tramosPorVerso: readonly (readonly TramoRima[])[]): Extension[] {
  const porRama = new Map<number, Extension>();
  tramosPorVerso.forEach((tramos, verso) => {
    for (const { idRama } of tramos.flatMap(({ partes }) => partes)) {
      const extension = porRama.get(idRama);
      if (extension === undefined) porRama.set(idRama, { idRama, primero: verso, ultimo: verso });
      else extension.ultimo = verso;
    }
  });
  return [...porRama.values()];
}

/**
 * Aspecto de cada rama de rima según dónde aparece; la rama principal de un grupo lleva el
 * número del grupo. Cada una toma el color que lleva más versos sin usarse, así dos cercanas
 * nunca comparten color mientras la paleta alcance. Recibe los tramos de cada verso, en orden.
 */
export function aspectosDeGrupos(
  tramosPorVerso: readonly (readonly TramoRima[])[],
): ReadonlyMap<number, AspectoDeGrupo> {
  const aspectos = new Map<number, AspectoDeGrupo>();
  // Por color, el último verso de cada grupo que lo usó.
  const usos = Array.from({ length: COLORES_DE_GRUPO }, (): number[] => []);

  for (const { idRama, primero, ultimo } of extensiones(tramosPorVerso)) {
    let elegido = 0;
    let masAntiguo = Infinity;
    usos.forEach((finales, color) => {
      const final = Math.max(-1, ...finales);
      if (final < masAntiguo) {
        masAntiguo = final;
        elegido = color;
      }
    });
    const finales = usos[elegido] ?? [];
    const simultaneos = finales.filter((final) => final >= primero).length;
    finales.push(ultimo);
    aspectos.set(idRama, {
      color: elegido + 1,
      linea: LINEAS[simultaneos % LINEAS.length] ?? 'abajo',
    });
  }
  return aspectos;
}
