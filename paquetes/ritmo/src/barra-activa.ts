import type { Loop } from './loop';

export interface CompasSonando {
  /** Compás de la rejilla; dentro de un loop se repite. */
  readonly compas: number;
  /** Vueltas completas del loop. */
  readonly vueltas: number;
}

/** Compases desde el primer golpe o, con loop, desde su inicio. No retrocede en cada vuelta. */
export function compasTranscurrido({ compas, vueltas }: CompasSonando, loop?: Loop): number {
  return loop === undefined ? compas : compas - loop.compasInicial + vueltas * loop.compases;
}

/**
 * Línea que toca en un compás, a razón de una por compás; `null` antes de la primera y
 * después de la última. `consumeCompas` dice, por línea, si ocupa un compás: las vacías no.
 * El desfase son los compases que espera la letra; negativo, los que se adelanta.
 */
export function lineaActiva(
  compas: number,
  desfase: number,
  consumeCompas: readonly boolean[],
): number | null {
  const barra = compas - desfase;
  if (barra < 0) return null;
  let vistas = 0;
  for (const [linea, consume] of consumeCompas.entries()) {
    if (!consume) continue;
    if (vistas === barra) return linea;
    vistas += 1;
  }
  return null;
}
