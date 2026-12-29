import { plegarPulso, posicionEnLoop, type Loop } from './loop';
import { separarPorCompas, tiempoDePulso, ultimoIndiceHasta, type Rejilla } from './rejilla';
import { exigirFinito } from './validacion';
import { exigirVelocidad } from './velocidad';

/** En el instante `reproduccion` del reloj de audio, la pista suena desde `pista`. */
export interface OrigenDeReproduccion {
  readonly reproduccion: number;
  readonly pista: number;
}

export interface DefinicionDeReproduccion {
  readonly rejilla: Rejilla;
  readonly origen: OrigenDeReproduccion;
  /** Por defecto, 1. */
  readonly velocidad?: number;
  readonly loop?: Loop;
}

/** Estado validado de una reproducción en curso. Se crea con `crearReproduccion`. */
export interface Reproduccion {
  readonly rejilla: Rejilla;
  readonly origen: OrigenDeReproduccion;
  readonly velocidad: number;
  readonly loop: Loop | undefined;
}

interface EventoBase {
  /** Instante exacto en el reloj de reproducción. */
  readonly tiempo: number;
  readonly tiempoDePista: number;
  /** Compás de la rejilla; dentro de un loop se repite. */
  readonly compas: number;
  /** Compás sin plegar el loop: crece de uno en uno. Sirve para contar compases transcurridos. */
  readonly compasLineal: number;
}

export interface EventoDePulso extends EventoBase {
  readonly tipo: 'pulso';
  readonly pulso: number;
  readonly esPrimero: boolean;
  /** Duración del pulso en tiempo de reproducción, para ubicar subdivisiones. */
  readonly duracion: number;
}

export interface EventoDeCompas extends EventoBase {
  readonly tipo: 'compas';
}

/** El loop vuelve a su inicio. La primera entrada a la región no es una vuelta. */
export interface EventoDeVuelta extends EventoBase {
  readonly tipo: 'vuelta';
  /** Vueltas completadas, desde 1. */
  readonly vuelta: number;
}

export type EventoDeRitmo = EventoDePulso | EventoDeCompas | EventoDeVuelta;

export interface PosicionDeReproduccion {
  readonly tiempoDePista: number;
  readonly vueltas: number;
}

/** Un origen posterior al loop se lleva a su equivalente dentro de la región. */
export function crearReproduccion(definicion: DefinicionDeReproduccion): Reproduccion {
  const { rejilla, origen, velocidad = 1, loop } = definicion;
  exigirVelocidad(velocidad);
  exigirFinito(origen.reproduccion, 'el origen de reproducción');
  exigirFinito(origen.pista, 'el origen de pista');
  const pista = loop ? posicionEnLoop(rejilla, loop, origen.pista).tiempo : origen.pista;
  return { rejilla, velocidad, loop, origen: { reproduccion: origen.reproduccion, pista } };
}

/** Instante de un pulso de la línea continua, calculado siempre desde su índice. */
function instanteDePulso({ rejilla, origen, velocidad }: Reproduccion, indice: number): number {
  return origen.reproduccion + (tiempoDePulso(rejilla, indice) - origen.pista) / velocidad;
}

function ultimoPulsoHasta(reproduccion: Reproduccion, instante: number): number {
  const { rejilla, origen, velocidad } = reproduccion;
  const pistaSinPlegar = origen.pista + (instante - origen.reproduccion) * velocidad;
  const estimacion = (pistaSinPlegar - rejilla.primerTiempo) / rejilla.duracionDePulso;
  return ultimoIndiceHasta(instante, estimacion, (indice) => instanteDePulso(reproduccion, indice));
}

function ubicarPulso({ rejilla, loop }: Reproduccion, indice: number) {
  return loop ? plegarPulso(rejilla, loop, indice) : { indiceDePulso: indice, vueltas: 0 };
}

function eventosDePulso(reproduccion: Reproduccion, indice: number, tiempo: number): EventoDeRitmo[] {
  const { rejilla, loop, velocidad } = reproduccion;
  const { indiceDePulso, vueltas } = ubicarPulso(reproduccion, indice);
  const { compas, pulso } = separarPorCompas(rejilla, indiceDePulso);
  const base: EventoBase = {
    tiempo,
    tiempoDePista: tiempoDePulso(rejilla, indiceDePulso),
    compas,
    compasLineal: separarPorCompas(rejilla, indice).compas,
  };
  const eventoDePulso: EventoDePulso = {
    ...base,
    tipo: 'pulso',
    pulso,
    esPrimero: pulso === 0,
    duracion: rejilla.duracionDePulso / velocidad,
  };
  if (pulso !== 0) return [eventoDePulso];

  const eventoDeCompas: EventoDeCompas = { ...base, tipo: 'compas' };
  const empiezaVuelta = vueltas > 0 && compas === loop?.compasInicial;
  if (!empiezaVuelta) return [eventoDeCompas, eventoDePulso];
  return [{ ...base, tipo: 'vuelta', vuelta: vueltas }, eventoDeCompas, eventoDePulso];
}

/**
 * Eventos con `desde <= tiempo < hasta`, en orden; con el mismo tiempo van vuelta, compás
 * y pulso. No guarda estado: intervalos contiguos cubren cada evento exactamente una vez.
 */
export function eventosEntre(
  reproduccion: Reproduccion,
  desde: number,
  hasta: number,
): EventoDeRitmo[] {
  if (!Number.isFinite(desde) || !Number.isFinite(hasta) || hasta < desde) {
    throw new RangeError(`El intervalo [${desde}, ${hasta}) no es válido.`);
  }
  const inicio = Math.max(desde, reproduccion.origen.reproduccion);
  if (inicio >= hasta) return [];

  const anterior = ultimoPulsoHasta(reproduccion, inicio);
  let indice = instanteDePulso(reproduccion, anterior) < inicio ? anterior + 1 : anterior;
  let tiempo = instanteDePulso(reproduccion, indice);
  const eventos: EventoDeRitmo[] = [];
  while (tiempo < hasta) {
    eventos.push(...eventosDePulso(reproduccion, indice, tiempo));
    indice += 1;
    tiempo = instanteDePulso(reproduccion, indice);
  }
  return eventos;
}

/**
 * Punto de la pista que suena en un instante, coherente con los eventos: en el instante de
 * una vuelta ya está en el inicio del loop. Antes del origen, la pista espera en su inicio.
 */
export function posicionDeReproduccion(
  reproduccion: Reproduccion,
  instante: number,
): PosicionDeReproduccion {
  exigirFinito(instante, 'el instante de reproducción');
  const { rejilla, origen, velocidad } = reproduccion;
  if (instante <= origen.reproduccion) return { tiempoDePista: origen.pista, vueltas: 0 };

  const indice = ultimoPulsoHasta(reproduccion, instante);
  const { indiceDePulso, vueltas } = ubicarPulso(reproduccion, indice);
  const avance = (instante - instanteDePulso(reproduccion, indice)) * velocidad;
  return { tiempoDePista: tiempoDePulso(rejilla, indiceDePulso) + avance, vueltas };
}
