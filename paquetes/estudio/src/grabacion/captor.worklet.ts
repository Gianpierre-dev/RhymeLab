/* Corre en el hilo de audio: aquí no hay `window` ni módulos de la app. */

/** Lo que `lib.dom` no describe del entorno de un AudioWorklet. */
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(nombre: string, clase: new () => AudioWorkletProcessor): void;
/** Muestras desde que empezó el contexto: el reloj de audio, exacto. */
declare const currentFrame: number;

/** Múltiplo del bloque del navegador (128), para que cada envío se llene justo. */
const MUESTRAS_POR_ENVIO = 4096;
const MUESTRAS_POR_BLOQUE = 128;

/** Junta lo que entra y lo envía con el número de su primera muestra. */
class Captor extends AudioWorkletProcessor {
  #activo = true;
  #envio = new Float32Array(MUESTRAS_POR_ENVIO);
  #llenas = 0;
  #inicio = 0;

  constructor() {
    super();
    this.port.onmessage = () => {
      this.#activo = false;
      this.#enviar();
      this.port.postMessage('fin');
    };
  }

  process([entrada]: readonly (readonly Float32Array[])[]): boolean {
    if (!this.#activo) return false;
    if (this.#llenas === 0) this.#inicio = currentFrame;
    const canal = entrada?.[0];
    // Sin señal queda el silencio: el tiempo tiene que avanzar igual.
    if (canal !== undefined) this.#envio.set(canal, this.#llenas);
    this.#llenas += canal?.length ?? MUESTRAS_POR_BLOQUE;
    if (this.#llenas >= MUESTRAS_POR_ENVIO) this.#enviar();
    return true;
  }

  #enviar(): void {
    if (this.#llenas === 0) return;
    const muestras = this.#envio.slice(0, this.#llenas);
    this.port.postMessage({ inicio: this.#inicio, muestras }, [muestras.buffer]);
    this.#envio.fill(0);
    this.#llenas = 0;
  }
}

registerProcessor('captor', Captor);

export {};
