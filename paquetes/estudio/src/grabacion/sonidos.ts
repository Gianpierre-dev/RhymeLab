import type { ClicDeEntrada, EntradaDeVoz } from '@rhymelab/ritmo';

const DURACION_DEL_CLIC = 0.05;
const SILENCIO = 0.0001;
/** Segundos en que se acomoda un cambio de volumen, para que no chasquee. */
const SUAVIDAD = 0.015;

function programarClic(contexto: AudioContext, { tiempo, esPrimero }: ClicDeEntrada): AudioNode {
  const oscilador = contexto.createOscillator();
  oscilador.frequency.value = esPrimero ? 1_600 : 1_100;
  const volumen = contexto.createGain();
  volumen.gain.setValueAtTime(esPrimero ? 0.5 : 0.35, tiempo);
  volumen.gain.exponentialRampToValueAtTime(SILENCIO, tiempo + DURACION_DEL_CLIC);
  // Directo a la salida: la cuenta no es parte del beat.
  oscilador.connect(volumen).connect(contexto.destination);
  oscilador.start(tiempo);
  oscilador.stop(tiempo + DURACION_DEL_CLIC);
  return volumen;
}

/** Programa la cuenta de entrada. Devuelve cómo callar lo que falte. */
export function contarEntrada(
  contexto: AudioContext,
  clics: readonly ClicDeEntrada[],
): () => void {
  const nodos = clics.map((clic) => programarClic(contexto, clic));
  return () => nodos.forEach((nodo) => nodo.disconnect());
}

export function fijarVolumen({ gain, context }: GainNode, volumen: number): void {
  gain.setTargetAtTime(volumen, context.currentTime, SUAVIDAD);
}

/** La voz de una toma, sonando. */
export class VozDeToma {
  readonly #fuente: AudioBufferSourceNode;
  readonly #volumen: GainNode;

  constructor(contexto: AudioContext, audio: AudioBuffer, volumen: number) {
    this.#fuente = contexto.createBufferSource();
    this.#fuente.buffer = audio;
    this.#volumen = contexto.createGain();
    this.#volumen.gain.value = volumen;
    this.#fuente.connect(this.#volumen).connect(contexto.destination);
  }

  sonar(inicioDelBeat: number, { desde, espera }: EntradaDeVoz, alTerminar: () => void): void {
    this.#fuente.onended = alTerminar;
    this.#fuente.start(inicioDelBeat + espera, desde);
  }

  fijarVolumen(volumen: number): void {
    fijarVolumen(this.#volumen, volumen);
  }

  callar(): void {
    this.#fuente.onended = null;
    this.#fuente.disconnect();
    this.#volumen.disconnect();
  }
}
