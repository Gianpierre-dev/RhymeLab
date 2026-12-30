import { motivoDe } from './motivo';

export type EstadoDeGuardado =
  | { readonly fase: 'guardado' }
  | { readonly fase: 'guardando' }
  | { readonly fase: 'error'; readonly motivo: string };

export interface OpcionesDeGuardado<E> {
  /** Milisegundos sin cambios antes de escribir. */
  readonly espera: number;
  /** Tope de esa espera cuando los cambios no paran. */
  readonly esperaMaxima: number;
  readonly escribir: (escritura: E) => Promise<void>;
  readonly alCambiar: (estado: EstadoDeGuardado) => void;
}

/**
 * Junta los cambios seguidos y escribe el último de cada clave. Un cambio sigue pendiente
 * hasta que su escritura termina, y las escrituras nunca se enciman.
 */
export class GuardadoConEspera<E> {
  readonly #opciones: OpcionesDeGuardado<E>;
  readonly #porEscribir = new Map<string, () => E>();
  #estado: EstadoDeGuardado = { fase: 'guardado' };
  #temporizador: ReturnType<typeof setTimeout> | undefined;
  /** Momento en que se escribe aunque sigan llegando cambios. */
  #plazo: number | null = null;
  #tanda: Promise<void> = Promise.resolve();

  constructor(opciones: OpcionesDeGuardado<E>) {
    this.#opciones = opciones;
  }

  /** Lo que se perdería si la pestaña se cerrara ahora. */
  get pendientes(): E[] {
    return [...this.#porEscribir.values()].map((crear) => crear());
  }

  /** `crear` se llama al escribir: anotar no cuesta nada mientras se teclea. */
  anotar(clave: string, crear: () => E): void {
    this.#porEscribir.set(clave, crear);
    this.#avisar({ fase: 'guardando' });

    const { espera, esperaMaxima } = this.#opciones;
    const ahora = Date.now();
    this.#plazo ??= ahora + esperaMaxima;
    clearTimeout(this.#temporizador);
    this.#temporizador = setTimeout(
      () => void this.vaciar(),
      Math.min(espera, Math.max(0, this.#plazo - ahora)),
    );
  }

  /** Escribe ya todo lo pendiente, incluido lo que antes falló. No rechaza: avisa el estado. */
  vaciar(): Promise<void> {
    clearTimeout(this.#temporizador);
    this.#plazo = null;
    this.#tanda = this.#tanda.then(() => this.#escribirTanda());
    return this.#tanda;
  }

  /**
   * Escribe lo pendiente y corre la tarea sin que ninguna escritura se cruce con ella. La tarea
   * no puede esperar a `vaciar`, que a su vez la espera a ella.
   */
  enExclusiva<T>(tarea: () => Promise<T>): Promise<T> {
    const turno = this.vaciar().then(tarea);
    this.#tanda = turno.then(
      () => undefined,
      () => undefined,
    );
    return turno;
  }

  tienePendiente(clave: string): boolean {
    return this.#porEscribir.has(clave);
  }

  /** Olvida un cambio sin escribirlo. */
  descartar(clave: string): void {
    if (this.#porEscribir.delete(clave) && this.#porEscribir.size === 0) {
      this.#avisar({ fase: 'guardado' });
    }
  }

  async #escribirTanda(): Promise<void> {
    if (this.#porEscribir.size === 0) return;
    this.#avisar({ fase: 'guardando' });
    let motivo: string | undefined;
    for (const [clave, crear] of [...this.#porEscribir]) {
      try {
        await this.#opciones.escribir(crear());
        // Si llegó otro cambio mientras tanto, ese sigue pendiente.
        if (this.#porEscribir.get(clave) === crear) this.#porEscribir.delete(clave);
      } catch (error) {
        console.warn(`No se pudo guardar «${clave}».`, error);
        motivo = motivoDe(error);
      }
    }
    if (motivo !== undefined) this.#avisar({ fase: 'error', motivo });
    else if (this.#porEscribir.size === 0) this.#avisar({ fase: 'guardado' });
  }

  #avisar(estado: EstadoDeGuardado): void {
    if (estado.fase === this.#estado.fase && estado.fase !== 'error') return;
    this.#estado = estado;
    this.#opciones.alCambiar(estado);
  }
}
