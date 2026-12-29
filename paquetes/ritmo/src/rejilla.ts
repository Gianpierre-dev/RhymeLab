import { esFigura, exigirCompas, type Compas, type Figura } from './compas';
import { exigirBpm, exigirEntero, exigirFinito } from './validacion';

/** Figura que cuenta el BPM. En 6/8 suele ser la negra con puntillo. */
export interface UnidadDelBpm {
  readonly figura: Figura;
  readonly puntillo: boolean;
}

export const NEGRA: UnidadDelBpm = { figura: 4, puntillo: false };

export interface DefinicionDeRejilla {
  readonly bpm: number;
  readonly compas: Compas;
  /** Segundos de la pista original donde cae el primer golpe. Por defecto, 0. */
  readonly primerTiempo?: number;
  /** Por defecto, la negra. */
  readonly unidadDelBpm?: UnidadDelBpm;
}

/** Rejilla de tempo constante, en segundos de la pista original. Se crea con `crearRejilla`. */
export interface Rejilla {
  readonly bpm: number;
  readonly compas: Compas;
  readonly primerTiempo: number;
  readonly unidadDelBpm: UnidadDelBpm;
  readonly duracionDePulso: number;
  readonly duracionDeCompas: number;
}

export interface PosicionEnRejilla {
  /** Negativo antes del primer tiempo. */
  readonly compas: number;
  /** Pulso dentro del compás, desde 0. */
  readonly pulso: number;
  /** Pulsos desde el primer tiempo, sin separar por compases. */
  readonly indiceDePulso: number;
  /** Parte del pulso ya transcurrida, en [0, 1). */
  readonly fraccion: number;
}

export function crearRejilla(definicion: DefinicionDeRejilla): Rejilla {
  const { bpm, compas, primerTiempo = 0, unidadDelBpm = NEGRA } = definicion;
  exigirBpm(bpm);
  exigirCompas(compas);
  exigirFinito(primerTiempo, 'el primer tiempo');
  if (!esFigura(unidadDelBpm.figura)) {
    throw new RangeError(`El BPM no puede contar la figura ${String(unidadDelBpm.figura)}.`);
  }

  const pulsosPorUnidad = (compas.figura / unidadDelBpm.figura) * (unidadDelBpm.puntillo ? 1.5 : 1);
  const duracionDePulso = 60 / (bpm * pulsosPorUnidad);
  return {
    bpm,
    compas,
    primerTiempo,
    unidadDelBpm,
    duracionDePulso,
    duracionDeCompas: duracionDePulso * compas.pulsos,
  };
}

/** Se multiplica desde el índice, sin sumar duraciones, para no acumular error. */
export function tiempoDePulso(rejilla: Rejilla, indiceDePulso: number): number {
  exigirEntero(indiceDePulso, 'el índice de pulso');
  return rejilla.primerTiempo + indiceDePulso * rejilla.duracionDePulso;
}

export function tiempoDeCompas(rejilla: Rejilla, indiceDeCompas: number): number {
  exigirEntero(indiceDeCompas, 'el índice de compás');
  return tiempoDePulso(rejilla, indiceDeCompas * rejilla.compas.pulsos);
}

export function separarPorCompas(
  { compas }: Rejilla,
  indiceDePulso: number,
): Pick<PosicionEnRejilla, 'compas' | 'pulso'> {
  const indiceDeCompas = Math.floor(indiceDePulso / compas.pulsos);
  return { compas: indiceDeCompas, pulso: indiceDePulso - indiceDeCompas * compas.pulsos };
}

/**
 * Mayor índice cuyo inicio no es posterior a `limite`. Parte de una estimación y la
 * corrige con `inicioDe`: la división sola falla por redondeo justo en los límites.
 */
export function ultimoIndiceHasta(
  limite: number,
  estimacion: number,
  inicioDe: (indice: number) => number,
): number {
  let indice = Math.floor(estimacion);
  while (inicioDe(indice) > limite) indice -= 1;
  while (inicioDe(indice + 1) <= limite) indice += 1;
  return indice;
}

export function posicionEn(rejilla: Rejilla, tiempo: number): PosicionEnRejilla {
  exigirFinito(tiempo, 'el tiempo');
  const { primerTiempo, duracionDePulso } = rejilla;
  const inicioDe = (indice: number) => tiempoDePulso(rejilla, indice);
  const indiceDePulso = ultimoIndiceHasta(
    tiempo,
    (tiempo - primerTiempo) / duracionDePulso,
    inicioDe,
  );
  const inicio = inicioDe(indiceDePulso);
  return {
    ...separarPorCompas(rejilla, indiceDePulso),
    indiceDePulso,
    fraccion: (tiempo - inicio) / (inicioDe(indiceDePulso + 1) - inicio),
  };
}

/** Tiempo del pulso más cercano; a mitad de camino, el siguiente. */
export function ajustarAPulso(rejilla: Rejilla, tiempo: number): number {
  const { indiceDePulso, fraccion } = posicionEn(rejilla, tiempo);
  return tiempoDePulso(rejilla, fraccion < 0.5 ? indiceDePulso : indiceDePulso + 1);
}

/** Inicio del compás más cercano; a mitad de camino, el siguiente. */
export function ajustarACompas(rejilla: Rejilla, tiempo: number): number {
  const { compas, pulso, fraccion } = posicionEn(rejilla, tiempo);
  const estaEnLaPrimeraMitad = pulso + fraccion < rejilla.compas.pulsos / 2;
  return tiempoDeCompas(rejilla, estaEnLaPrimeraMitad ? compas : compas + 1);
}
