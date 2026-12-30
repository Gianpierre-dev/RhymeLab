import type { EventoDeRitmo } from '@rhymelab/ritmo';
import type { OyenteDeRitmo } from '../logica/planificador';

export interface CambioDeEstimulo {
  /** Desde 0. */
  readonly indice: number;
  /** Instante exacto en el reloj de audio. */
  readonly tiempo: number;
}

/** Decide cuándo cambia el estímulo. Todos los instantes son del reloj de audio, en segundos. */
export interface ProgramaDeCambios {
  /** Último cambio ocurrido; `null` si todavía no hubo ninguno. */
  vigente(instante: number): CambioDeEstimulo | null;
  /** Cuánto falta para el próximo, en la unidad del programa; `null` antes del primero. */
  faltan(instante: number): number | null;
}

/** El primer estímulo sale en `inicio`. No depende del tempo ni de que suene algo. */
export class CambiosPorSegundos implements ProgramaDeCambios {
  readonly #inicio: number;
  readonly #cada: number;

  constructor(inicio: number, cada: number) {
    this.#inicio = inicio;
    this.#cada = cada;
  }

  vigente(instante: number): CambioDeEstimulo | null {
    if (instante < this.#inicio) return null;
    // La división puede quedar corta por redondeo justo en el instante de un cambio.
    const estimado = Math.floor((instante - this.#inicio) / this.#cada);
    const indice = this.#tiempoDe(estimado + 1) <= instante ? estimado + 1 : estimado;
    return { indice, tiempo: this.#tiempoDe(indice) };
  }

  faltan(instante: number): number | null {
    const cambio = this.vigente(instante);
    return cambio && this.#tiempoDe(cambio.indice + 1) - instante;
  }

  /** Siempre desde el inicio, para no acumular error. */
  #tiempoDe(indice: number): number {
    return this.#inicio + indice * this.#cada;
  }
}

/**
 * El estímulo cambia en los límites de compás que anuncia el reloj del reproductor, cada
 * tantos. Guarda los límites y no los cambios: así, cuando el reproductor cancela lo que venía
 * por un cambio de tempo, la cuenta se rehace sola.
 */
export class CambiosPorCompases implements ProgramaDeCambios, OyenteDeRitmo {
  readonly #cada: number;
  #limites: number[] = [];

  constructor(cada: number) {
    this.#cada = cada;
  }

  programar(eventos: readonly EventoDeRitmo[]): void {
    for (const { tipo, tiempo } of eventos) if (tipo === 'compas') this.#limites.push(tiempo);
  }

  cancelarDesde(instante: number): void {
    this.#limites = this.#limites.filter((tiempo) => tiempo < instante);
  }

  vigente(instante: number): CambioDeEstimulo | null {
    const transcurridos = this.#compasEn(instante);
    if (transcurridos < 0) return null;
    const indice = Math.floor(transcurridos / this.#cada);
    return { indice, tiempo: this.#limites[indice * this.#cada] };
  }

  faltan(instante: number): number | null {
    const transcurridos = this.#compasEn(instante);
    return transcurridos < 0 ? null : this.#cada - (transcurridos % this.#cada);
  }

  /** Compases completos desde el primero; -1 si no empezó ninguno. */
  #compasEn(instante: number): number {
    return this.#limites.findLastIndex((tiempo) => tiempo <= instante);
  }
}
