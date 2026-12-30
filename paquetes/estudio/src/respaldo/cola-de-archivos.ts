import { esperaCreciente } from '../sincronizacion/programador';

/** Qué hacer cuando un archivo no se pudo mover. */
export type Falla =
  | {
      readonly accion: 'reintentar';
      /** Lo que hay que esperar sí o sí, en milisegundos. Sin esto, cada vez más. */
      readonly esperaMs?: number;
    }
  /** Ese archivo no se podrá mover; los demás siguen. */
  | { readonly accion: 'descartar'; readonly motivo: string }
  /** Ningún archivo se podrá mover por ahora. */
  | { readonly accion: 'parar'; readonly causa: CausaDeParada };

export type CausaDeParada =
  | 'sinEspacio'
  | 'sinSesion'
  /** El servidor no tiene dónde guardar archivos: no se vuelve a intentar en esta sesión. */
  | 'sinServicio';

export interface Reloj {
  /** Devuelve cómo cancelarlo. */
  programar(espera: number, tarea: () => void): () => void;
}

export interface OpcionesDeCola<T> {
  /** Lo que falta mover ahora, en orden. */
  readonly pendientes: () => Promise<readonly T[]>;
  readonly claveDe: (tarea: T) => string;
  readonly mover: (tarea: T) => Promise<void>;
  readonly clasificar: (error: unknown) => Falla;
  readonly alCambiar: () => void;
  readonly hayConexion: () => boolean;
  readonly reloj: Reloj;
  /** Entre 0 y 1. */
  readonly azar?: () => number;
}

interface Espera {
  readonly cancelar: () => void;
  /** La pidió el servidor: no se acorta. */
  readonly obligada: boolean;
}

/**
 * Mueve archivos de a uno. No recuerda qué falta: lo pregunta cada vez, así que al recargar la
 * página sigue donde estaba.
 */
export class ColaDeArchivos<T> {
  enCurso: string | null = null;
  parada: CausaDeParada | null = null;
  /** Los que no se pueden mover, con su motivo. */
  readonly descartados = new Map<string, string>();

  readonly #opciones: OpcionesDeCola<T>;
  /** Cuántas veces falló cada uno: el que más falló va al final. */
  readonly #intentos = new Map<string, number>();
  #fallosSeguidos = 0;
  #espera: Espera | null = null;
  #corriendo = false;
  #otraVuelta = false;
  #detenida = false;

  constructor(opciones: OpcionesDeCola<T>) {
    this.#opciones = opciones;
  }

  /** Puede haber algo nuevo que mover. No acorta una espera. */
  revisar(): void {
    if (this.#corriendo) {
      this.#otraVuelta = true;
      return;
    }
    if (this.#detenida || this.parada !== null || this.#espera !== null) return;
    void this.#correr();
  }

  /** Volvió la conexión o el usuario lo pidió: vale la pena intentar todo de nuevo. */
  reanudar(): void {
    if (this.parada === 'sinServicio') return;
    this.parada = null;
    this.descartados.clear();
    if (this.#espera?.obligada === false) this.#cancelarEspera();
    this.#opciones.alCambiar();
    this.revisar();
  }

  detener(): void {
    this.#detenida = true;
    this.#cancelarEspera();
  }

  #cancelarEspera(): void {
    this.#espera?.cancelar();
    this.#espera = null;
  }

  async #correr(): Promise<void> {
    this.#corriendo = true;
    try {
      while (await this.#moverSiguiente());
    } catch (error) {
      // No se pudo leer qué falta; se vuelve a mirar en la próxima revisión.
      console.warn('No se pudo revisar el respaldo.', error);
    } finally {
      this.#corriendo = false;
    }
  }

  /** Devuelve si conviene seguir. */
  async #moverSiguiente(): Promise<boolean> {
    this.#otraVuelta = false;
    if (this.#detenida || !this.#opciones.hayConexion()) return false;
    const tarea = await this.#elegir();
    if (tarea === undefined) return this.#otraVuelta;

    const clave = this.#opciones.claveDe(tarea);
    this.#mostrar(clave);
    try {
      await this.#opciones.mover(tarea);
      this.#intentos.delete(clave);
      this.#fallosSeguidos = 0;
      return true;
    } catch (error) {
      return this.#resolver(clave, this.#opciones.clasificar(error));
    } finally {
      this.#mostrar(null);
    }
  }

  async #elegir(): Promise<T | undefined> {
    const intentosDe = (tarea: T) => this.#intentos.get(this.#opciones.claveDe(tarea)) ?? 0;
    return (await this.#opciones.pendientes())
      .filter((tarea) => !this.descartados.has(this.#opciones.claveDe(tarea)))
      .toSorted((una, otra) => intentosDe(una) - intentosDe(otra))[0];
  }

  #resolver(clave: string, falla: Falla): boolean {
    if (this.#detenida) return false;
    if (falla.accion === 'descartar') {
      this.descartados.set(clave, falla.motivo);
      return true;
    }
    if (falla.accion === 'parar') {
      this.parada = falla.causa;
      return false;
    }
    this.#intentos.set(clave, (this.#intentos.get(clave) ?? 0) + 1);
    this.#esperar(falla.esperaMs);
    return false;
  }

  #esperar(obligada: number | undefined): void {
    const { reloj, azar = Math.random } = this.#opciones;
    const espera = obligada ?? esperaCreciente(this.#fallosSeguidos, azar());
    if (obligada === undefined) this.#fallosSeguidos += 1;
    const cancelar = reloj.programar(espera, () => {
      this.#espera = null;
      this.revisar();
    });
    this.#espera = { cancelar, obligada: obligada !== undefined };
  }

  #mostrar(clave: string | null): void {
    this.enCurso = clave;
    this.#opciones.alCambiar();
  }
}
