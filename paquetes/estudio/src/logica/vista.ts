import type { Silaba, TramoRima, VersoAnalizado } from '@rhymelab/motor';

/** Largos mínimos que se pueden elegir. Con 1 se ven todas las internas. */
export const MINIMOS_DE_INTERNAS = [1, 2, 3, 4] as const;

/** Qué rimas se muestran. No cambia el análisis. */
export interface Vista {
  readonly filtro: 'todas' | 'multisilabicas';
  /** Sílabas de núcleo que necesita una rima interna para mostrarse. */
  readonly minimoInternas: (typeof MINIMOS_DE_INTERNAS)[number];
  /** Muestra los ecos de consonantes, con un trazo aparte del de las rimas. */
  readonly ecos: boolean;
  /** Muestra los calcos de sonido, con un trazo por encima del texto. */
  readonly calcos: boolean;
}

export const VISTA_INICIAL: Vista = {
  filtro: 'todas',
  minimoInternas: 2,
  ecos: true,
  calcos: true,
};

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
 * El largo mínimo afecta a las rimas internas detectadas y, de las finales, solo a las
 * asonantes de 1 sílaba (soy / corazón), que casi no se oyen. Lo que marcó el usuario se ve siempre.
 */
function tramosDelVerso(
  { tramos, silabas }: VersoAnalizado,
  { filtro, minimoInternas }: Vista,
): TramoRima[] {
  return tramos.filter((tramo) => {
    if (filtro === 'multisilabicas' && tramo.cantidadSilabas < MINIMO_MULTISILABICO) return false;
    if (tramo.origen === 'manual') return true;
    const nucleo = largoDelNucleo(tramo, silabas);
    if (tramo.esFinal) return nucleo > 1 || tramo.tipo === 'consonante' || minimoInternas === 1;
    return nucleo >= minimoInternas;
  });
}

/**
 * Tramos que se muestran en cada verso de la letra. Un tramo cuyo grupo quedó sin otro
 * tramo visible se oculta también: pintado solo, parecería rimar con algo que no se ve.
 */
export function tramosVisiblesDeLetra(
  versos: readonly VersoAnalizado[],
  vista: Vista,
): TramoRima[][] {
  const porVerso = versos.map((verso) => tramosDelVerso(verso, vista));
  const cantidades = new Map<number, number>();
  for (const { idGrupo } of porVerso.flat()) {
    cantidades.set(idGrupo, (cantidades.get(idGrupo) ?? 0) + 1);
  }
  return porVerso.map((tramos) =>
    tramos.filter(({ idGrupo }) => (cantidades.get(idGrupo) ?? 0) > 1),
  );
}
