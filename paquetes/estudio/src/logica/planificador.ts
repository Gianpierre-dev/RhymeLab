import {
  eventosEntre,
  posicionDeReproduccion,
  posicionEn,
  type EventoDeRitmo,
  type PosicionEnRejilla,
  type Rejilla,
  type Reproduccion,
} from '@rhymelab/ritmo';

/** El reloj de audio. `AudioContext.currentTime` en la app; un número en las pruebas. */
export interface Reloj {
  /** Segundos. */
  readonly ahora: number;
}

/** Reproducción sin cambios desde su origen hasta que otra la reemplaza. */
export interface Tramo {
  readonly reproduccion: Reproduccion;
  /** Instante del reloj donde acaba la pista; `null` si no acaba. */
  readonly fin: number | null;
  /** Semitonos que se suman a la pista. */
  readonly tono: number;
}

/**
 * Recibe los eventos antes de que suenen, cada uno con su instante exacto en el reloj de
 * audio. Todo llega una sola vez, salvo lo que se cancela: después de `cancelarDesde`
 * llegan de nuevo los eventos de ese instante en adelante.
 */
export interface OyenteDeRitmo {
  /** La reproducción empieza, o cambia, en `tramo.reproduccion.origen.reproduccion`. */
  empezar?(tramo: Tramo): void;
  programar(eventos: readonly EventoDeRitmo[]): void;
  /** Lo programado desde ese instante ya no va: hubo un cambio o se detuvo. */
  cancelarDesde(instante: number): void;
}

export interface PosicionMusical extends PosicionEnRejilla {
  readonly tiempoDePista: number;
  readonly vueltas: number;
}

/** Segundos que se recuerda un tramo ya reemplazado: lo que se oye va detrás del reloj. */
const MEMORIA = 1;

const origenDe =({ reproduccion }: Tramo) => reproduccion.origen.reproduccion;

/**
 * Reloj musical compartido. Quien lo despierta no decide cuándo suena nada: cada despertar
 * entrega los eventos que faltan hasta la anticipación, con tiempos del reloj de audio.
 */
export class Planificador {
  readonly #reloj: Reloj;
  readonly #anticipacion: number;
  readonly #oyentes = new Set<OyenteDeRitmo>();
  /** En orden. Hay más de uno mientras un cambio ya está planeado y aún no suena. */
  #tramos: readonly Tramo[] = [];
  #programadoHasta = 0;

  constructor(reloj: Reloj, anticipacion: number) {
    this.#reloj = reloj;
    this.#anticipacion = anticipacion;
  }

  get ahora(): number {
    return this.#reloj.ahora;
  }

  /** Rejilla del último tramo planeado; `null` si no suena nada. */
  get rejilla(): Rejilla | null {
    return this.#tramos.at(-1)?.reproduccion.rejilla ?? null;
  }

  /** La pista llegó a su final. */
  get termino(): boolean {
    const fin = this.#tramos.at(-1)?.fin ?? null;
    return fin !== null && this.ahora >= fin;
  }

  /** Quien llega con la reproducción en marcha recibe también lo que ya estaba programado. */
  suscribir(oyente: OyenteDeRitmo): () => void {
    this.#oyentes.add(oyente);
    const tramo = this.#tramos.at(-1);
    if (tramo !== undefined) {
      oyente.empezar?.(tramo);
      oyente.programar(this.#eventosEntre(this.ahora, this.#programadoHasta));
    }
    return () => this.#oyentes.delete(oyente);
  }

  /** Empieza a reproducir o, si ya sonaba algo, lo reemplaza desde el origen del tramo. */
  reproducir(tramo: Tramo): void {
    const inicio = origenDe(tramo);
    if (this.#tramos.length > 0) {
      this.#programarHasta(inicio);
      this.#cancelarDesde(inicio);
    }
    this.#tramos = [...this.#tramos.filter((anterior) => origenDe(anterior) < inicio), tramo];
    this.#programadoHasta = inicio;
    for (const oyente of this.#oyentes) oyente.empezar?.(tramo);
    this.despertar();
  }

  detener(): void {
    if (this.#tramos.length === 0) return;
    this.#tramos = [];
    this.#cancelarDesde(this.ahora);
  }

  despertar(): void {
    if (this.#tramos.length === 0) return;
    this.#programarHasta(this.ahora + this.#anticipacion);
    this.#olvidarTramosPasados();
  }

  /** Dónde va la reproducción en un instante del reloj; `null` si no suena nada. */
  posicion(instante = this.ahora): PosicionMusical | null {
    const tramo =
      this.#tramos.findLast((candidato) => origenDe(candidato) <= instante) ?? this.#tramos[0];
    if (tramo === undefined) return null;

    const { reproduccion, fin } = tramo;
    const posicion = posicionDeReproduccion(reproduccion, Math.min(instante, fin ?? instante));
    return { ...posicionEn(reproduccion.rejilla, posicion.tiempoDePista), ...posicion };
  }

  #cancelarDesde(instante: number): void {
    for (const oyente of this.#oyentes) oyente.cancelarDesde(instante);
  }

  #programarHasta(hasta: number): void {
    if (hasta <= this.#programadoHasta) return;
    const eventos = this.#eventosEntre(this.#programadoHasta, hasta);
    this.#programadoHasta = hasta;
    if (eventos.length === 0) return;
    for (const oyente of this.#oyentes) oyente.programar(eventos);
  }

  #eventosEntre(desde: number, hasta: number): EventoDeRitmo[] {
    return this.#tramos.flatMap((tramo, i) => {
      const siguiente = this.#tramos[i + 1];
      const limite = Math.min(
        hasta,
        tramo.fin ?? Infinity,
        siguiente === undefined ? Infinity : origenDe(siguiente),
      );
      const inicio = Math.max(desde, origenDe(tramo));
      return inicio < limite ? eventosEntre(tramo.reproduccion, inicio, limite) : [];
    });
  }

  #olvidarTramosPasados(): void {
    const limite = this.ahora - MEMORIA;
    const actual = this.#tramos.findLastIndex((tramo) => origenDe(tramo) <= limite);
    if (actual > 0) this.#tramos = this.#tramos.slice(actual);
  }
}
