import type { VersoAnalizado } from '@rhymelab/motor';

export interface FilaDelMargen {
  /** Número de barra, desde 1, sin contar las líneas sin sílabas. */
  readonly barra: number;
  /** `gramaticales / métricas`. */
  readonly conteo: string;
}

/** Una fila por línea de la letra; `null` si la línea no tiene sílabas. */
export function filasDelMargen(versos: readonly VersoAnalizado[]): (FilaDelMargen | null)[] {
  let barra = 0;
  return versos.map(({ silabasGramaticales, silabasMetricas }) => {
    if (silabasGramaticales === 0) return null;
    barra += 1;
    return { barra, conteo: `${silabasGramaticales} / ${silabasMetricas}` };
  });
}
