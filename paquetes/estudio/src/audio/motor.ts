import type { EventoDeRitmo } from '@rhymelab/ritmo';
import { Planificador, type OyenteDeRitmo, type Tramo } from '../logica/planificador';
import { VozDeBeat } from './voz-de-beat';
import { VozDirecta } from './voz-directa';
import type { VozEstirada } from './voz-estirada';

type Voz = Required<OyenteDeRitmo>;

/**
 * Más de un segundo, porque con la pestaña oculta el navegador despierta los temporizadores
 * una vez por segundo. No retrasa los cambios: lo ya programado se cancela.
 */
const ANTICIPACION = 2;
/** El temporizador solo despierta al planificador; los tiempos salen del reloj de audio. */
const MILISEGUNDOS_ENTRE_DESPERTARES = 250;
/** Aviso mínimo para que un cambio llegue a tiempo al hilo de audio. */
const AVISO = 0.06;

const pideEstirar = ({ reproduccion, tono }: Tramo) => reproduccion.velocidad !== 1 || tono !== 0;

/** Único dueño del `AudioContext`. Traduce lo que dicta el planificador a sonido. */
export class MotorDeAudio implements Voz {
  readonly planificador: Planificador;
  readonly #alTerminar: () => void;
  #contexto: AudioContext | null = null;
  #salida: GainNode | null = null;
  #pista: AudioBuffer | null = null;
  #beat: VozDeBeat | null = null;
  #directa: VozDirecta | null = null;
  #estirada: Promise<VozEstirada> | null = null;
  #estiradaLista: VozEstirada | null = null;
  #voz: Voz | null = null;
  #temporizador: ReturnType<typeof setInterval> | undefined;

  constructor(alTerminar: () => void) {
    const tiempo = () => this.#contexto?.currentTime ?? 0;
    this.planificador = new Planificador(
      {
        get ahora() {
          return tiempo();
        },
      },
      ANTICIPACION,
    );
    this.#alTerminar = alTerminar;
    this.planificador.suscribir(this);
  }

  /** Se crea al pedirlo por primera vez, que debe ser tras un gesto del usuario. */
  get contexto(): AudioContext {
    this.#contexto ??= new AudioContext({ latencyHint: 'interactive' });
    return this.#contexto;
  }

  get salida(): GainNode {
    if (this.#salida === null) {
      this.#salida = this.contexto.createGain();
      this.#salida.connect(this.contexto.destination);
    }
    return this.#salida;
  }

  /** Segundos entre que un sonido se programa y se oye, según el navegador. */
  get latenciaDeSalida(): number {
    return this.#contexto?.outputLatency ?? 0;
  }

  /** Primer instante en que un cambio puede sonar a tiempo. Estirar necesita más aviso. */
  proximoInstante(estirando: boolean): number {
    const interviene = estirando || this.#voz === this.#estiradaLista;
    const latencia = interviene ? (this.#estiradaLista?.latencia ?? 0) : 0;
    return this.contexto.currentTime + AVISO + latencia;
  }

  get estiradorListo(): boolean {
    return this.#estiradaLista !== null;
  }

  async activar(): Promise<void> {
    if (this.contexto.state !== 'running') await this.contexto.resume();
  }

  decodificar(datos: ArrayBuffer): Promise<AudioBuffer> {
    return this.contexto.decodeAudioData(datos);
  }

  get pista(): AudioBuffer | null {
    return this.#pista;
  }

  /** Con `null` vuelve el beat sintetizado. */
  usarPista(pista: AudioBuffer | null): void {
    this.#pista = pista;
    this.#directa = pista && new VozDirecta(this.contexto, this.salida, pista);
    // Cada pista estrena su nodo: así una carga a medias no se mezcla con la siguiente.
    this.#estiradaLista?.desconectar();
    this.#estiradaLista = null;
    this.#estirada = null;
  }

  /** Descarga el módulo de velocidad y tono, solo la primera vez, y le entrega la pista. */
  async prepararEstirador(): Promise<void> {
    if (this.#pista === null) return;
    const pendiente = (this.#estirada ??= this.#crearEstirada(this.#pista));
    try {
      const voz = await pendiente;
      if (this.#estirada === pendiente) this.#estiradaLista = voz;
      else voz.desconectar();
    } catch (error) {
      if (this.#estirada === pendiente) this.#estirada = null;
      throw error;
    }
  }

  reproducir(tramo: Tramo): void {
    this.planificador.reproducir(tramo);
    this.#temporizador ??= setInterval(() => this.#despertar(), MILISEGUNDOS_ENTRE_DESPERTARES);
  }

  detener(): void {
    clearInterval(this.#temporizador);
    this.#temporizador = undefined;
    this.planificador.detener();
  }

  empezar(tramo: Tramo): void {
    this.#voz = this.#elegirVoz(tramo);
    this.#voz.empezar(tramo);
  }

  programar(eventos: readonly EventoDeRitmo[]): void {
    this.#voz?.programar(eventos);
  }

  cancelarDesde(instante: number): void {
    this.#voz?.cancelarDesde(instante);
  }

  #despertar(): void {
    this.planificador.despertar();
    if (this.planificador.termino) this.#alTerminar();
  }

  #elegirVoz(tramo: Tramo): Voz {
    if (this.#directa === null) return (this.#beat ??= new VozDeBeat(this.contexto, this.salida));
    if (pideEstirar(tramo) && this.#estiradaLista !== null) return this.#estiradaLista;
    return this.#directa;
  }

  async #crearEstirada(pista: AudioBuffer): Promise<VozEstirada> {
    const { VozEstirada } = await import('./voz-estirada');
    const voz = await VozEstirada.crear(this.contexto, this.salida);
    await voz.usarPista(pista);
    return voz;
  }
}
