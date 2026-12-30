import type { EventoDeRitmo, Reproduccion } from '@rhymelab/ritmo';
import type { OyenteDeRitmo, Tramo } from '../logica/planificador';
import { ponerseAlDia, trozoDeVuelta, trozoInicial, type Trozo } from '../logica/trozos';
import { anotarTrozo } from './diagnostico';

/** Cruce entre un trozo y el siguiente: evita el chasquido del corte sin que se note. */
const FUNDIDO = 0.004;

interface TrozoProgramado {
  readonly trozo: Trozo;
  readonly fuente: AudioBufferSourceNode;
  readonly volumen: GainNode;
}

const finDe = ({ cuando, duracion }: Trozo) => cuando + duracion;

/** La pista a su velocidad y tono originales. Cada vuelta del loop es un trozo aparte. */
export class VozDirecta implements OyenteDeRitmo {
  readonly #contexto: BaseAudioContext;
  readonly #destino: AudioNode;
  readonly #pista: AudioBuffer;
  #reproduccion: Reproduccion | null = null;
  #programados: TrozoProgramado[] = [];

  constructor(contexto: BaseAudioContext, destino: AudioNode, pista: AudioBuffer) {
    this.#contexto = contexto;
    this.#destino = destino;
    this.#pista = pista;
  }

  empezar({ reproduccion }: Tramo): void {
    this.#reproduccion = reproduccion;
    this.#sonar(trozoInicial(reproduccion, this.#pista.duration));
  }

  programar(eventos: readonly EventoDeRitmo[]): void {
    if (this.#reproduccion === null) return;
    for (const { tipo, tiempo } of eventos) {
      if (tipo !== 'vuelta') continue;
      this.#sonar(trozoDeVuelta(this.#reproduccion, tiempo, this.#pista.duration));
    }
  }

  cancelarDesde(instante: number): void {
    for (const { trozo, fuente, volumen } of this.#programados) {
      if (trozo.cuando >= instante) {
        fuente.disconnect();
        continue;
      }
      if (finDe(trozo) <= instante) continue;
      volumen.gain.cancelScheduledValues(instante);
      this.#apagar(fuente, volumen, instante);
    }
    this.#programados = this.#programados.filter(({ trozo }) => trozo.cuando < instante);
  }

  #sonar(previsto: Trozo | null): void {
    const ahora = this.#contexto.currentTime;
    const trozo = previsto && ponerseAlDia(previsto, ahora);
    if (trozo === null) return;
    if (import.meta.env.DEV) anotarTrozo(trozo, ahora);

    const fuente = this.#contexto.createBufferSource();
    fuente.buffer = this.#pista;
    const volumen = this.#contexto.createGain();
    fuente.connect(volumen).connect(this.#destino);
    volumen.gain.setValueAtTime(0, trozo.cuando);
    volumen.gain.linearRampToValueAtTime(1, trozo.cuando + FUNDIDO);
    fuente.start(trozo.cuando, trozo.desde);
    this.#apagar(fuente, volumen, finDe(trozo));

    this.#programados = [
      ...this.#programados.filter((anterior) => finDe(anterior.trozo) + FUNDIDO > ahora),
      { trozo, fuente, volumen },
    ];
  }

  /** Baja mientras el trozo siguiente sube, así que entre los dos no queda hueco. */
  #apagar(fuente: AudioBufferSourceNode, volumen: GainNode, instante: number): void {
    volumen.gain.setValueAtTime(1, instante);
    volumen.gain.linearRampToValueAtTime(0, instante + FUNDIDO);
    fuente.stop(instante + FUNDIDO);
  }
}
