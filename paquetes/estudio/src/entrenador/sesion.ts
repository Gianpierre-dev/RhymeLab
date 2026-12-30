import type { ModoDeEntrenamiento } from '@rhymelab/contratos';
import { sanearSesion } from '../almacen/sesion-admisible';
import type { DatosDeSesion, Intervalo } from '../almacen/tipos';
import type { CambioDeEstimulo, ProgramaDeCambios } from './cambios';
import type { Rotacion } from './rotacion';

export interface Escena {
  /** `null` antes del primer cambio. */
  readonly estimulo: string | null;
  readonly siguiente: string;
  readonly cambio: CambioDeEstimulo | null;
  /** Compases o segundos, según el intervalo. */
  readonly faltan: number | null;
}

export interface DefinicionDeSesion {
  readonly modo: ModoDeEntrenamiento;
  readonly intervalo: Intervalo;
  readonly rotacion: Rotacion;
  readonly programa: ProgramaDeCambios;
  /** Milisegundos desde 1970. */
  readonly iniciadaEn: number;
}

/** Une cuándo cambia el estímulo con cuál toca. Los instantes son del reloj de audio. */
export class SesionDeEntrenamiento {
  readonly #definicion: DefinicionDeSesion;

  constructor(definicion: DefinicionDeSesion) {
    this.#definicion = definicion;
  }

  mirar(instante: number): Escena {
    const { programa, rotacion } = this.#definicion;
    const cambio = programa.vigente(instante);
    return {
      estimulo: cambio && rotacion.ver(cambio.indice),
      siguiente: rotacion.ver(cambio === null ? 0 : cambio.indice + 1),
      cambio,
      faltan: programa.faltan(instante),
    };
  }

  /** `null` si no llegó a mostrarse nada. */
  registro(instante: number, finalizadaEn: number): DatosDeSesion | null {
    const { modo, intervalo, rotacion, iniciadaEn } = this.#definicion;
    const cantidad = this.#mostrados(instante);
    if (cantidad === 0) return null;
    // El reloj del equipo puede atrasarse a mitad de la sesión: no debe terminar antes de empezar.
    return sanearSesion({
      modo,
      intervalo,
      iniciadaEn: new Date(iniciadaEn).toISOString(),
      finalizadaEn: new Date(finalizadaEn).toISOString(),
      duracionSegundos: Math.max(0, Math.round((finalizadaEn - iniciadaEn) / 1000)),
      estimulos: Array.from({ length: cantidad }, (_, i) => rotacion.ver(i)),
    });
  }

  /** Cierra la sesión: la próxima con la misma rotación sigue por lo que no se mostró. */
  terminar(instante: number, finalizadaEn: number): DatosDeSesion | null {
    const registro = this.registro(instante, finalizadaEn);
    this.#definicion.rotacion.avanzar(this.#mostrados(instante));
    return registro;
  }

  #mostrados(instante: number): number {
    const cambio = this.#definicion.programa.vigente(instante);
    return cambio === null ? 0 : cambio.indice + 1;
  }
}
