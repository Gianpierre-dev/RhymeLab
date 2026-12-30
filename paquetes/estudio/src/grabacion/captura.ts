import urlDelCaptor from './captor.worklet?worker&url';

export interface AudioCapturado {
  readonly muestras: Float32Array;
  /** Instante del reloj de audio de la primera muestra. */
  readonly inicio: number;
}

interface Envio {
  readonly inicio: number;
  readonly muestras: Float32Array;
}

/** Una toma vive en memoria hasta guardarse: a los 10 minutos se corta sola. */
export const SEGUNDOS_MAXIMOS = 600;

/** Milisegundos que se espera al hilo de audio, por si el sistema lo suspendió. */
const ESPERA_DEL_CIERRE = 1_000;

/** La voz tal como suena: el navegador no debe tocarla ni atrasarla. */
const SIN_PROCESAR: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

/** Pide permiso si hace falta. Falla con el `DOMException` del navegador. */
export async function abrirMicrofono(): Promise<MediaStream> {
  if (!globalThis.isSecureContext) throw new DOMException('Contexto no seguro', 'SecurityError');
  return navigator.mediaDevices.getUserMedia({ audio: SIN_PROCESAR });
}

export function cerrarMicrofono(microfono: MediaStream): void {
  for (const pista of microfono.getTracks()) pista.stop();
}

/** Segundos que informa el dispositivo de entrada. No todos los navegadores lo dicen. */
export function latenciaDeEntrada(microfono: MediaStream): number | undefined {
  const ajustes: MediaTrackSettings & { latency?: number } =
    microfono.getAudioTracks()[0]?.getSettings() ?? {};
  return ajustes.latency;
}

const modulos = new WeakMap<BaseAudioContext, Promise<void>>();

/** Una vez por contexto. Si falla la descarga, la próxima vez se intenta de nuevo. */
function cargarCaptor(contexto: BaseAudioContext): Promise<void> {
  const previo = modulos.get(contexto);
  if (previo !== undefined) return previo;
  const carga = contexto.audioWorklet.addModule(urlDelCaptor).catch((error: unknown) => {
    modulos.delete(contexto);
    throw error;
  });
  modulos.set(contexto, carga);
  return carga;
}

/** Guarda en memoria lo que llega del micrófono, fechado con el reloj de audio. */
export class Captura {
  readonly #contexto: BaseAudioContext;
  readonly #fuente: AudioNode;
  readonly #nodo: AudioWorkletNode;
  readonly #envios: Envio[] = [];
  #alCerrar: () => void = () => undefined;

  private constructor(contexto: BaseAudioContext, fuente: AudioNode) {
    this.#contexto = contexto;
    this.#fuente = fuente;
    this.#nodo = new AudioWorkletNode(contexto, 'captor', {
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    this.#nodo.port.onmessage = ({ data }: MessageEvent<Envio | 'fin'>) => {
      if (data === 'fin') this.#alCerrar();
      else if (this.#segundos <= SEGUNDOS_MAXIMOS) this.#envios.push(data);
    };
    // Conectado a la salida para que el navegador lo procese; lo que emite es silencio.
    fuente.connect(this.#nodo).connect(contexto.destination);
  }

  get #segundos(): number {
    const [primero] = this.#envios;
    const ultimo = this.#envios.at(-1);
    if (primero === undefined || ultimo === undefined) return 0;
    return (ultimo.inicio - primero.inicio) / this.#contexto.sampleRate;
  }

  static async abrir(contexto: AudioContext, microfono: MediaStream): Promise<Captura> {
    await cargarCaptor(contexto);
    return new Captura(contexto, contexto.createMediaStreamSource(microfono));
  }

  async terminar(): Promise<AudioCapturado> {
    const cierre = new Promise<void>((cumplir) => {
      this.#alCerrar = cumplir;
      setTimeout(cumplir, ESPERA_DEL_CIERRE);
    });
    this.#nodo.port.postMessage('terminar');
    await cierre;
    this.#desconectar();
    return this.#unir();
  }

  descartar(): void {
    this.#nodo.port.postMessage('terminar');
    this.#desconectar();
  }

  #desconectar(): void {
    this.#fuente.disconnect();
    this.#nodo.disconnect();
  }

  #unir(): AudioCapturado {
    const primero = this.#envios[0]?.inicio ?? 0;
    const largo = this.#envios.reduce((suma, { muestras }) => suma + muestras.length, 0);
    const muestras = new Float32Array(largo);
    let desde = 0;
    for (const envio of this.#envios) {
      muestras.set(envio.muestras, desde);
      desde += envio.muestras.length;
    }
    return { muestras, inicio: primero / this.#contexto.sampleRate };
  }
}
