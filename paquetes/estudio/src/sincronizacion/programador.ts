export type Falla =
  | { readonly fase: 'sinSesion' }
  | { readonly fase: 'sinConexion' }
  | {
      readonly fase: 'error';
      readonly motivo: string;
      /** Lo que pidió esperar el servidor. */
      readonly esperaMs?: number;
    };
export type EstadoDeCiclo =
  | { readonly fase: 'sincronizando' }
  | { readonly fase: 'sincronizado' }
  | Falla;

/* Milisegundos. */
export const PERIODO = 30_000;
export const ESPERA_TRAS_GUARDAR = 3_000;
export const ESPERA_MAXIMA_TRAS_GUARDAR = 15_000;
export const PRIMER_REINTENTO = 5_000;
export const REINTENTO_MAXIMO = 300_000;
/** Volver a la pestaña antes de esto no repite el ciclo. */
export const PAUSA_ENTRE_VISITAS = 5_000;
/** Cuánto se aparta cada reintento de su espera, para que no coincidan todos los clientes. */
const VARIACION = 0.25;

/** Milisegundos hasta el próximo intento, cada vez más. `azar` va de 0 a 1. */
export function esperaCreciente(fallosSeguidos: number, azar: number): number {
  const espera = Math.min(REINTENTO_MAXIMO, PRIMER_REINTENTO * 2 ** fallosSeguidos);
  return espera * (1 + VARIACION * (2 * azar - 1));
}

export type Motivo = 'ahora' | 'pestana' | 'guardado';

export interface OpcionesDelProgramador {
  readonly ejecutar: () => Promise<void>;
  readonly clasificar: (error: unknown) => Falla;
  readonly alCambiar: (estado: EstadoDeCiclo) => void;
  readonly hayConexion: () => boolean;
  readonly estaVisible: () => boolean;
  /** Entre 0 y 1. */
  readonly azar?: () => number;
}

/** Decide cuándo corre cada ciclo de sincronización. Nunca corren dos a la vez. */
export class Programador {
  readonly #opciones: OpcionesDelProgramador;
  #temporizador: ReturnType<typeof setTimeout> | undefined;
  #corriendo = false;
  #detenido = false;
  #falla: Falla | null = null;
  #fallosSeguidos = 0;
  /** Lo que se pidió mientras corría un ciclo. */
  #enEspera: 'ahora' | 'guardado' | null = null;
  /** Momento en que se sube lo guardado aunque se siga escribiendo. */
  #plazo: number | null = null;
  #ultimoCiclo = -Infinity;
  #noAntesDe = 0;

  constructor(opciones: OpcionesDelProgramador) {
    this.#opciones = opciones;
  }

  pedir(motivo: Motivo): void {
    if (this.#detenido) return;
    if (motivo === 'guardado') this.#pedirTrasGuardar();
    else if (motivo === 'ahora') this.#pedirAhora();
    else if (this.#convieneAlVolver()) this.#pedirAhora();
  }

  detener(): void {
    this.#detenido = true;
    clearTimeout(this.#temporizador);
  }

  #convieneAlVolver(): boolean {
    if (this.#corriendo || this.#falla?.fase === 'sinSesion') return false;
    return Date.now() - this.#ultimoCiclo >= PAUSA_ENTRE_VISITAS;
  }

  #pedirAhora(): void {
    if (this.#corriendo) {
      this.#enEspera = 'ahora';
      return;
    }
    const espera = this.#noAntesDe - Date.now();
    if (espera > 0) this.#programar(espera, () => void this.#correr(true));
    else void this.#correr(true);
  }

  #pedirTrasGuardar(): void {
    if (this.#corriendo) {
      this.#enEspera ??= 'guardado';
      return;
    }
    // Tras un fallo ya hay un reintento en camino, y se llevará también esto.
    if (this.#falla !== null) return;
    const ahora = Date.now();
    this.#plazo ??= ahora + ESPERA_MAXIMA_TRAS_GUARDAR;
    const espera = Math.min(ESPERA_TRAS_GUARDAR, Math.max(0, this.#plazo - ahora));
    this.#programar(espera, () => void this.#correr(true));
  }

  #programar(espera: number, tarea: () => void): void {
    clearTimeout(this.#temporizador);
    this.#temporizador = setTimeout(tarea, espera);
  }

  #programarPeriodo(): void {
    this.#programar(PERIODO, () => {
      // Oculta, no hace falta: al volver a la pestaña se pide otra vez.
      if (this.#opciones.estaVisible()) void this.#correr(false);
    });
  }

  async #correr(seAnuncia: boolean): Promise<void> {
    clearTimeout(this.#temporizador);
    this.#plazo = null;
    if (!this.#opciones.hayConexion()) {
      this.#falla = { fase: 'sinConexion' };
      this.#opciones.alCambiar(this.#falla);
      this.#programarPeriodo();
      return;
    }
    this.#corriendo = true;
    if (seAnuncia) this.#opciones.alCambiar({ fase: 'sincronizando' });
    this.#falla = await this.#intentar();
    this.#corriendo = false;
    this.#ultimoCiclo = Date.now();
    if (this.#detenido) return;
    this.#opciones.alCambiar(this.#falla ?? { fase: 'sincronizado' });
    this.#continuar();
  }

  async #intentar(): Promise<Falla | null> {
    try {
      await this.#opciones.ejecutar();
      return null;
    } catch (error) {
      return this.#opciones.clasificar(error);
    }
  }

  #continuar(): void {
    const pedido = this.#enEspera;
    this.#enEspera = null;
    this.#noAntesDe = 0;
    if (this.#falla === null) {
      this.#fallosSeguidos = 0;
      this.#programarPeriodo();
      if (pedido !== null) this.pedir(pedido);
      return;
    }
    if (this.#falla.fase === 'sinSesion') {
      if (pedido === 'ahora') this.#pedirAhora();
      return;
    }
    this.#programar(this.#esperaDelReintento(this.#falla), () => void this.#correr(false));
  }

  #esperaDelReintento(falla: Falla): number {
    if (falla.fase === 'error' && falla.esperaMs !== undefined) {
      this.#noAntesDe = Date.now() + falla.esperaMs;
      return falla.esperaMs;
    }
    const espera = esperaCreciente(this.#fallosSeguidos, (this.#opciones.azar ?? Math.random)());
    this.#fallosSeguidos += 1;
    return espera;
  }
}
