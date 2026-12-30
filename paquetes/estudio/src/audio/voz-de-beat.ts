import { patronDeBeat, type EventoDeRitmo, type GolpeDePatron } from '@rhymelab/ritmo';
import { golpesDe, golpesPendientes, type Golpe } from '../logica/golpes';
import type { OyenteDeRitmo, Tramo } from '../logica/planificador';
import { crearRuido, programarGolpe, type SonidoProgramado } from './sintesis';

/** Un golpe más atrasado que esto ya no se toca: sonaría fuera de lugar. */
const ATRASO_TOLERADO = 0.02;

/** Beat sintetizado que suena cuando no hay pista. */
export class VozDeBeat implements OyenteDeRitmo {
  readonly #contexto: BaseAudioContext;
  readonly #destino: AudioNode;
  readonly #ruido: AudioBuffer;
  #patron: readonly GolpeDePatron[] = [];
  #programados: SonidoProgramado[] = [];

  constructor(contexto: BaseAudioContext, destino: AudioNode) {
    this.#contexto = contexto;
    this.#destino = destino;
    this.#ruido = crearRuido(contexto);
  }

  empezar({ reproduccion }: Tramo): void {
    this.#patron = patronDeBeat(reproduccion.rejilla.compas);
    this.#tocar(golpesPendientes(this.#patron, reproduccion));
  }

  programar(eventos: readonly EventoDeRitmo[]): void {
    this.#tocar(golpesDe(this.#patron, eventos));
  }

  cancelarDesde(instante: number): void {
    for (const sonido of this.#programados) if (sonido.tiempo >= instante) sonido.callar();
    this.#programados = this.#programados.filter(({ tiempo }) => tiempo < instante);
  }

  #tocar(golpes: readonly Golpe[]): void {
    const limite = this.#contexto.currentTime - ATRASO_TOLERADO;
    const taller = { contexto: this.#contexto, ruido: this.#ruido, destino: this.#destino };
    this.#programados = [
      ...this.#programados.filter(({ tiempo }) => tiempo >= limite),
      ...golpes
        .filter(({ tiempo }) => tiempo >= limite)
        .map((golpe) => programarGolpe(taller, golpe)),
    ];
  }
}
