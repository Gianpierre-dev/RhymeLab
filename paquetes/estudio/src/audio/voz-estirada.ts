import { regionDeLoop } from '@rhymelab/ritmo';
import urlDelEstirador from 'signalsmith-stretch?url';
import type { OyenteDeRitmo, Tramo } from '../logica/planificador';

/** Parte de la interfaz de Signalsmith Stretch que se usa; el paquete no trae tipos. */
interface NodoDeEstirado extends AudioWorkletNode {
  schedule(cambio: CambioDeEstirado): Promise<unknown>;
  addBuffers(canales: readonly Float32Array[], transferibles: ArrayBuffer[]): Promise<number>;
  dropBuffers(): Promise<unknown>;
  latency(): Promise<number>;
}

interface CambioDeEstirado {
  readonly active: boolean;
  /** Instante del reloj de audio. */
  readonly output: number;
  /** Punto de la pista. */
  readonly input?: number;
  readonly rate?: number;
  readonly semitones?: number;
  /** Iguales entre sí cuando no hay loop. */
  readonly loopStart?: number;
  readonly loopEnd?: number;
}

interface ModuloDeEstirado {
  readonly default: ((contexto: BaseAudioContext) => Promise<NodoDeEstirado>) & { moduleUrl?: string };
}

const CANALES = 2;

/** La pista con otra velocidad o tono, sin que uno arrastre al otro. */
export class VozEstirada implements OyenteDeRitmo {
  /** Segundos de aviso que necesita un cambio para sonar a tiempo. */
  readonly latencia: number;
  readonly #nodo: NodoDeEstirado;

  private constructor(nodo: NodoDeEstirado, latencia: number) {
    this.#nodo = nodo;
    this.latencia = latencia;
  }

  static async crear(contexto: BaseAudioContext, destino: AudioNode): Promise<VozEstirada> {
    // El mismo archivo sirve en la página y en el AudioWorklet. No puede pasar por el
    // empaquetador: arma su código a partir de su propio texto, que se rompe al minificar.
    const { default: crearNodo } = (await import(
      /* @vite-ignore */ urlDelEstirador
    )) as ModuloDeEstirado;
    crearNodo.moduleUrl = urlDelEstirador;
    const nodo = await crearNodo(contexto);
    nodo.connect(destino);
    return new VozEstirada(nodo, await nodo.latency());
  }

  async usarPista(pista: AudioBuffer): Promise<void> {
    await this.#nodo.dropBuffers();
    const canales = Array.from({ length: Math.min(CANALES, pista.numberOfChannels) }, (_, canal) =>
      pista.getChannelData(canal).slice(),
    );
    await this.#nodo.addBuffers(
      canales,
      canales.map(({ buffer }) => buffer),
    );
  }

  empezar({ reproduccion, tono }: Tramo): void {
    const { rejilla, origen, velocidad, loop } = reproduccion;
    const region = loop && regionDeLoop(rejilla, loop);
    void this.#nodo.schedule({
      active: true,
      output: origen.reproduccion,
      input: origen.pista,
      rate: velocidad,
      semitones: tono,
      loopStart: region?.inicio ?? 0,
      loopEnd: region?.fin ?? 0,
    });
  }

  /** Nada que hacer: el nodo repite el loop por su cuenta con el mismo reloj de audio. */
  programar(): void {}

  cancelarDesde(instante: number): void {
    void this.#nodo.schedule({ active: false, output: instante });
  }

  /** Suelta también la copia de la pista que guarda el hilo de audio. */
  desconectar(): void {
    void this.#nodo.dropBuffers();
    this.#nodo.disconnect();
  }
}
