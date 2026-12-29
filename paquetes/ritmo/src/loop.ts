import { posicionEn, tiempoDeCompas, tiempoDePulso, type Rejilla } from './rejilla';
import { exigirEntero, exigirEnteroPositivo } from './validacion';

export interface Loop {
  readonly compasInicial: number;
  readonly compases: number;
}

/** Región `[inicio, fin)` en segundos de la pista. */
export interface RegionDeLoop {
  readonly inicio: number;
  readonly fin: number;
  readonly duracion: number;
}

export interface PosicionEnLoop {
  readonly tiempo: number;
  readonly vueltas: number;
}

interface PulsoEnLoop {
  readonly indiceDePulso: number;
  readonly vueltas: number;
}

export function crearLoop({ compasInicial, compases }: Loop): Loop {
  exigirEntero(compasInicial, 'el compás inicial');
  exigirEnteroPositivo(compases, 'los compases del loop');
  return { compasInicial, compases };
}

export function regionDeLoop(rejilla: Rejilla, { compasInicial, compases }: Loop): RegionDeLoop {
  const inicio = tiempoDeCompas(rejilla, compasInicial);
  const fin = tiempoDeCompas(rejilla, compasInicial + compases);
  return { inicio, fin, duracion: fin - inicio };
}

/** Lleva un pulso de la línea continua a su equivalente dentro del loop. */
export function plegarPulso({ compas }: Rejilla, loop: Loop, indiceDePulso: number): PulsoEnLoop {
  const primero = loop.compasInicial * compas.pulsos;
  const largo = loop.compases * compas.pulsos;
  const vueltas = Math.max(0, Math.floor((indiceDePulso - primero) / largo));
  return { indiceDePulso: indiceDePulso - vueltas * largo, vueltas };
}

/**
 * Tiempo de la pista que corresponde a un tiempo que avanza sin plegarse. Antes de la
 * región no hay repetición: se llega a ella de forma lineal.
 */
export function posicionEnLoop(rejilla: Rejilla, loop: Loop, tiempo: number): PosicionEnLoop {
  const { indiceDePulso } = posicionEn(rejilla, tiempo);
  const plegado = plegarPulso(rejilla, loop, indiceDePulso);
  if (plegado.vueltas === 0) return { tiempo, vueltas: 0 };

  const avance = tiempo - tiempoDePulso(rejilla, indiceDePulso);
  return {
    tiempo: tiempoDePulso(rejilla, plegado.indiceDePulso) + avance,
    vueltas: plegado.vueltas,
  };
}
