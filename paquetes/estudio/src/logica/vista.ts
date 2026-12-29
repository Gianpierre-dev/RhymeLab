import type { Silaba, TramoRima, VersoAnalizado } from '@rhymelab/motor';

/** Largos mínimos que se pueden elegir. Con 1 se ven todas las internas. */
export const MINIMOS_DE_INTERNAS = [1, 2, 3, 4] as const;

/** Qué rimas se muestran. No cambia el análisis. */
export interface Vista {
  readonly filtro: 'todas' | 'multisilabicas';
  /** Sílabas de núcleo que necesita una rima interna para mostrarse. */
  readonly minimoInternas: (typeof MINIMOS_DE_INTERNAS)[number];
}

export const VISTA_INICIAL: Vista = { filtro: 'todas', minimoInternas: 2 };

const MINIMO_MULTISILABICO = 2;

/** Sílabas del tramo desde su primera tónica hasta su final. */
export function largoDelNucleo(tramo: TramoRima, silabas: readonly Silaba[]): number {
  // Las sílabas de un número comparten rango: su cantidad la fija el tramo.
  const propias = silabas
    .filter(({ inicio, fin }) => inicio >= tramo.inicio && fin <= tramo.fin)
    .slice(-tramo.cantidadSilabas);
  const primeraTonica = propias.findIndex(({ tonica }) => tonica);
  return primeraTonica < 0 ? propias.length : propias.length - primeraTonica;
}

/**
 * Tramos de un verso que se muestran. El largo mínimo solo afecta a las rimas
 * internas detectadas: las finales y las que marcó el usuario se ven siempre.
 */
export function tramosVisibles(
  { tramos, silabas }: VersoAnalizado,
  { filtro, minimoInternas }: Vista,
): TramoRima[] {
  return tramos.filter((tramo) => {
    if (filtro === 'multisilabicas' && tramo.cantidadSilabas < MINIMO_MULTISILABICO) return false;
    if (tramo.esFinal || tramo.origen === 'manual') return true;
    return largoDelNucleo(tramo, silabas) >= minimoInternas;
  });
}
