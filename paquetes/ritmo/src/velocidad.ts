import { exigirBpm } from './validacion';

export const VELOCIDAD_MINIMA = 0.25;
export const VELOCIDAD_MAXIMA = 4;

export function exigirVelocidad(velocidad: number): void {
  if (velocidad >= VELOCIDAD_MINIMA && velocidad <= VELOCIDAD_MAXIMA) return;
  throw new RangeError(
    `La velocidad ${velocidad} está fuera del rango de ${VELOCIDAD_MINIMA} a ${VELOCIDAD_MAXIMA}.`,
  );
}

/** Convierte una duración de la pista original a segundos de reproducción. */
export function aTiempoDeReproduccion(duracionDePista: number, velocidad: number): number {
  exigirVelocidad(velocidad);
  return duracionDePista / velocidad;
}

/** Convierte una duración de reproducción a segundos de la pista original. */
export function aTiempoDePista(duracionDeReproduccion: number, velocidad: number): number {
  exigirVelocidad(velocidad);
  return duracionDeReproduccion * velocidad;
}

/** BPM que se escucha a la velocidad elegida. */
export function bpmEfectivo(bpm: number, velocidad: number): number {
  exigirBpm(bpm);
  exigirVelocidad(velocidad);
  return bpm * velocidad;
}

function escalarBpm(bpm: number, factor: number): number {
  exigirBpm(bpm);
  const escalado = bpm * factor;
  exigirBpm(escalado);
  return escalado;
}

export function mitadDeBpm(bpm: number): number {
  return escalarBpm(bpm, 0.5);
}

export function dobleDeBpm(bpm: number): number {
  return escalarBpm(bpm, 2);
}
