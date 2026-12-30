import { posicionEn, tiempoDeCompas, type Rejilla } from './rejilla';
import { exigirFinito } from './validacion';
import { exigirVelocidad } from './velocidad';

export interface Captura {
  /** Instante del reloj de audio en que se capturó la primera muestra. */
  readonly inicioDeCaptura: number;
  /** Instante del reloj de audio en que empezó el beat. */
  readonly inicioDelBeat: number;
  /** Segundos entre que el beat se programa y la voz que lo acompaña llega a la captura. */
  readonly latencia: number;
}

export interface EntradaDeVoz {
  /** Segundos de la captura que se saltan. */
  readonly desde: number;
  /** Segundos del beat que pasan antes de que entre la voz. */
  readonly espera: number;
}

export interface ClicDeEntrada {
  /** Instante del reloj de audio. */
  readonly tiempo: number;
  readonly esPrimero: boolean;
}

/** Suma de las latencias en segundos. Las que el navegador no informa cuentan como 0. */
export function estimarLatencia(partes: readonly (number | undefined)[]): number {
  return partes.reduce<number>(
    (suma, parte) => (parte !== undefined && parte > 0 && parte < Infinity ? suma + parte : suma),
    0,
  );
}

/**
 * Cómo colocar la captura para que la voz caiga donde se cantó. Quien canta oye el beat tarde
 * y su voz se recibe más tarde aún: lo capturado en `t` va con lo que sonó en `t - latencia`.
 */
export function entradaDeVoz({ inicioDeCaptura, inicioDelBeat, latencia }: Captura): EntradaDeVoz {
  exigirFinito(inicioDeCaptura, 'el inicio de la captura');
  exigirFinito(inicioDelBeat, 'el inicio del beat');
  exigirFinito(latencia, 'la latencia');
  const salto = inicioDelBeat + latencia - inicioDeCaptura;
  return { desde: Math.max(0, salto), espera: Math.max(0, -salto) };
}

/** Inicio del compás que contiene ese tiempo o, si cae antes de la pista, del primero que cabe. */
export function inicioDeCompasEn(rejilla: Rejilla, tiempo: number): number {
  const { compas } = posicionEn(rejilla, tiempo);
  const inicio = tiempoDeCompas(rejilla, compas);
  return inicio >= 0 ? inicio : tiempoDeCompas(rejilla, posicionEn(rejilla, 0).compas + 1);
}

/** Un clic por pulso durante el compás anterior al beat. */
export function clicsDeEntrada(
  rejilla: Rejilla,
  velocidad: number,
  inicioDelBeat: number,
): ClicDeEntrada[] {
  exigirVelocidad(velocidad);
  const { pulsos } = rejilla.compas;
  const duracion = rejilla.duracionDePulso / velocidad;
  return Array.from({ length: pulsos }, (_, pulso) => ({
    tiempo: inicioDelBeat - (pulsos - pulso) * duracion,
    esPrimero: pulso === 0,
  }));
}
