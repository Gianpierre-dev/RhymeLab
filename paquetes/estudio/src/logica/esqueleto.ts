import type { VersoAnalizado, Vocal } from '@rhymelab/motor';

export interface VocalDeEsqueleto {
  readonly vocal: Vocal;
  readonly tonica: boolean;
}

/** Vocal núcleo de cada sílaba del verso. */
export function esqueletoDe({ silabas }: VersoAnalizado): VocalDeEsqueleto[] {
  return silabas.map(({ nucleo, tonica }) => ({ vocal: nucleo, tonica }));
}

/** Verso que contiene una posición de la letra, incluido su final. */
export function versoEn(
  versos: readonly VersoAnalizado[],
  posicion: number,
): VersoAnalizado | undefined {
  return versos.find(({ inicio, fin }) => posicion >= inicio && posicion <= fin);
}
