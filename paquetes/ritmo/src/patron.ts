import { exigirCompas, type Compas } from './compas';

export type Instrumento = 'bombo' | 'caja' | 'hihat';

export interface GolpeDePatron {
  readonly instrumento: Instrumento;
  /** Pulso del compás, desde 0. */
  readonly pulso: number;
  /** Parte del pulso que se espera antes de sonar, en [0, 1). */
  readonly desfase: number;
  /** De 0 a 1. */
  readonly intensidad: number;
}

const INTENSIDAD = { bombo: 1, caja: 0.9, hihatEnPulso: 0.6, hihatEntrePulsos: 0.4 };

/**
 * Pulsos donde empieza cada grupo. Las negras y figuras mayores van sueltas; las corcheas
 * y menores, de tres en tres si el compás es divisible y, si no, de dos en dos con el
 * último grupo de tres (7/8 = 2+2+3).
 */
function iniciosDeGrupo({ pulsos, figura }: Compas): number[] {
  if (figura <= 4) return Array.from({ length: pulsos }, (_, pulso) => pulso);
  const tamano = pulsos % 3 === 0 ? 3 : 2;
  const grupos = Math.max(1, Math.floor(pulsos / tamano));
  return Array.from({ length: grupos }, (_, grupo) => grupo * tamano);
}

/** Bombo y caja se alternan; si los grupos son impares, el último también es caja. */
function instrumentoDeGrupo(grupo: number, cantidad: number): 'bombo' | 'caja' {
  const esUltimoImpar = cantidad > 1 && cantidad % 2 === 1 && grupo === cantidad - 1;
  return grupo % 2 === 1 || esUltimoImpar ? 'caja' : 'bombo';
}

/** Golpes de un compás del beat sintetizado, en orden. */
export function patronDeBeat(compas: Compas): readonly GolpeDePatron[] {
  exigirCompas(compas);
  const inicios = iniciosDeGrupo(compas);
  const desfasesDeHihat = compas.figura <= 4 ? [0, 0.5] : [0];

  return Array.from({ length: compas.pulsos }, (_, pulso): GolpeDePatron[] => {
    const hihats = desfasesDeHihat.map((desfase) => ({
      instrumento: 'hihat' as const,
      pulso,
      desfase,
      intensidad: desfase === 0 ? INTENSIDAD.hihatEnPulso : INTENSIDAD.hihatEntrePulsos,
    }));
    const grupo = inicios.indexOf(pulso);
    if (grupo === -1) return hihats;

    const instrumento = instrumentoDeGrupo(grupo, inicios.length);
    return [{ instrumento, pulso, desfase: 0, intensidad: INTENSIDAD[instrumento] }, ...hihats];
  }).flat();
}
