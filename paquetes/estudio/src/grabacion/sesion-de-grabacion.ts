import {
  clicsDeEntrada,
  codificarWav,
  entradaDeVoz,
  estimarLatencia,
  type ClicDeEntrada,
} from '@rhymelab/ritmo';
import type { BeatDeToma } from '../almacen/tipos';
import { reproductor } from '../reproductor.svelte';
import {
  abrirMicrofono,
  Captura,
  cerrarMicrofono,
  latenciaDeEntrada,
  type AudioCapturado,
} from './captura';
import { contarEntrada } from './sonidos';

/** Por debajo de esto, el micrófono no recibió nada: -60 dB. */
const PICO_AUDIBLE = 0.001;

export interface AudioGrabado {
  /** WAV mono que empieza junto con el beat. */
  readonly audio: Blob;
  readonly duracionSegundos: number;
  /** Fecha ISO en que se terminó. */
  readonly grabadaEn: string;
  /** Segundos, según el navegador. */
  readonly latenciaEstimada: number;
  readonly enSilencio: boolean;
}

/** Un micrófono abierto que espera al beat. */
export interface MicrofonoListo {
  readonly microfono: MediaStream;
  readonly captura: Captura;
}

/** Lo que suena, o sonaría, en el reproductor. */
export function beatActual(): BeatDeToma {
  const { pista, ajustes } = reproductor;
  return { pista: pista && { nombre: pista.nombre, duracion: pista.duracion }, ajustes };
}

/** El beat sintetizado no cambia de velocidad. */
function velocidadDe({ pista, ajustes }: BeatDeToma): number {
  return pista === null ? 1 : ajustes.velocidad;
}

/** Falla con el error del navegador; en ese caso no deja nada abierto. */
export async function prepararMicrofono(): Promise<MicrofonoListo> {
  const { contexto } = reproductor;
  await contexto.resume();
  const microfono = await abrirMicrofono();
  try {
    return { microfono, captura: await Captura.abrir(contexto, microfono) };
  } catch (error) {
    cerrarMicrofono(microfono);
    throw error;
  }
}

export function soltarMicrofono({ microfono, captura }: MicrofonoListo): void {
  captura.descartar();
  cerrarMicrofono(microfono);
}

function picoDe(muestras: Float32Array): number {
  return muestras.reduce((pico, muestra) => Math.max(pico, Math.abs(muestra)), 0);
}

/** Una grabación en curso, desde la cuenta de entrada hasta que se termina. */
export class SesionDeGrabacion {
  /** Instante del reloj de audio en que empieza el beat. */
  readonly inicioDelBeat: number;
  readonly inicioDePista: number;
  readonly beat: BeatDeToma;
  readonly #listo: MicrofonoListo;
  readonly #clics: readonly ClicDeEntrada[];
  readonly #callarCuenta: () => void;

  private constructor(listo: MicrofonoListo, inicioDelBeat: number) {
    this.#listo = listo;
    this.beat = beatActual();
    this.inicioDelBeat = inicioDelBeat;
    this.inicioDePista = reproductor.reloj.posicion(inicioDelBeat)?.tiempoDePista ?? 0;
    this.#clics = clicsDeEntrada(reproductor.rejilla, velocidadDe(this.beat), inicioDelBeat);
    this.#callarCuenta = contarEntrada(reproductor.contexto, this.#clics);
  }

  /** Pone el beat tras un compás de cuenta. `null` si el beat no pudo sonar. */
  static async empezar(listo: MicrofonoListo, desde: number): Promise<SesionDeGrabacion | null> {
    const espera = reproductor.rejilla.duracionDeCompas / velocidadDe(beatActual());
    const instante = await reproductor.reproducir({ desde, espera });
    return instante === null ? null : new SesionDeGrabacion(listo, instante);
  }

  /** Pulso de la cuenta que se oye, desde 1; 0 antes del primero. */
  pulsoDeEntrada(instante: number): number {
    return this.#clics.filter(({ tiempo }) => tiempo <= instante).length;
  }

  /** Avisa si el micrófono se desconecta a mitad de la toma. */
  alPerderMicrofono(avisar: () => void): void {
    this.#listo.microfono.getAudioTracks()[0]?.addEventListener('ended', avisar, { once: true });
  }

  cancelar(): void {
    this.#callarCuenta();
    soltarMicrofono(this.#listo);
  }

  /** `null` si no se alcanzó a grabar nada. */
  async terminar(): Promise<AudioGrabado | null> {
    const { microfono, captura } = this.#listo;
    const { contexto, reloj } = reproductor;
    const latenciaEstimada = estimarLatencia([
      contexto.baseLatency,
      reloj.latenciaDeSalida,
      latenciaDeEntrada(microfono),
    ]);
    const capturado = await captura.terminar();
    cerrarMicrofono(microfono);

    const muestras = this.#desdeElBeat(capturado, contexto.sampleRate);
    if (muestras.length === 0) return null;
    return {
      audio: new Blob([codificarWav([muestras], contexto.sampleRate)], { type: 'audio/wav' }),
      duracionSegundos: muestras.length / contexto.sampleRate,
      grabadaEn: new Date().toISOString(),
      latenciaEstimada,
      enSilencio: picoDe(muestras) < PICO_AUDIBLE,
    };
  }

  /** Quita la cuenta de entrada. La latencia no se corta: así se puede corregir después. */
  #desdeElBeat({ muestras, inicio }: AudioCapturado, frecuencia: number): Float32Array {
    const { desde } = entradaDeVoz({
      inicioDeCaptura: inicio,
      inicioDelBeat: this.inicioDelBeat,
      latencia: 0,
    });
    return muestras.subarray(Math.round(desde * frecuencia));
  }
}
