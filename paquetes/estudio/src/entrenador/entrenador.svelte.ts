import type { ModoDeEntrenamiento } from '@rhymelab/contratos';
import type { DatosDeSesion, Intervalo } from '../almacen/tipos';
import { anotarCambio } from '../audio/diagnostico';
import type { CopiaLocal } from '../copia-local.svelte';
import { reproductor } from '../reproductor.svelte';
import { BANCOS } from './bancos';
import { CambiosPorCompases, CambiosPorSegundos, type ProgramaDeCambios } from './cambios';
import { Rotaciones } from './rotacion';
import { SesionDeEntrenamiento, type Escena } from './sesion';

interface SesionEnCurso {
  readonly id: string;
  readonly sesion: SesionDeEntrenamiento;
  /** Deja de escuchar al reloj del reproductor. */
  readonly soltar: () => void;
  /** El beat lo puso el entrenador, así que también lo apaga. */
  readonly pusoElBeat: boolean;
}

function semillaAlAzar(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}

/** Estado del entrenador de freestyle y acciones sobre él. */
export class Entrenador {
  modo = $state<ModoDeEntrenamiento>('palabras');
  unidad = $state<Intervalo['unidad']>('compases');
  /** Cada unidad recuerda su cantidad. */
  cantidades = $state.raw<Readonly<Record<Intervalo['unidad'], number>>>({
    compases: 4,
    segundos: 15,
  });
  /** Lo que se ve; `null` sin una sesión en curso. */
  escena = $state.raw<Escena | null>(null);
  empezando = $state(false);
  /** Última sesión terminada. */
  ultima = $state.raw<DatosDeSesion | null>(null);

  readonly #copia: CopiaLocal;
  readonly #rotaciones = new Rotaciones(BANCOS, semillaAlAzar);
  #enCurso: SesionEnCurso | null = null;
  #instante = 0;
  /** Se pidió terminar mientras el audio todavía arrancaba. */
  #cancelado = false;

  constructor(copia: CopiaLocal) {
    this.#copia = copia;
  }

  // Son `get` y no `$derived`: un derivado muere con el panel que lo creó, y este objeto no.
  get intervalo(): Intervalo {
    return { unidad: this.unidad, cada: this.cantidades[this.unidad] };
  }

  /** Por compases, sin beat no hay cambios. */
  get esperaElBeat(): boolean {
    return this.escena !== null && this.unidad === 'compases' && !reproductor.sonando;
  }

  async empezar(): Promise<void> {
    if (this.#enCurso !== null || this.empezando) return;
    this.empezando = true;
    this.#cancelado = false;
    try {
      this.#enCurso = await this.#prepararSesion();
      if (this.#cancelado) this.terminar();
      this.mirar();
    } catch (error) {
      this.#copia.informar('No se pudo empezar la sesión.', error);
    } finally {
      this.empezando = false;
    }
  }

  /** Actualiza la escena con lo que se oye ahora. Se llama en cada cuadro. */
  mirar(): void {
    if (this.#enCurso === null) return;
    const { sesion, id } = this.#enCurso;
    const instante = this.#avanzarInstante();
    const escena = sesion.mirar(instante);
    const { cambio, estimulo } = escena;
    const anterior = this.escena?.cambio?.indice;
    this.escena = escena;
    if (cambio === null || estimulo === null || cambio.indice === anterior) return;
    if (import.meta.env.DEV) anotarCambio(cambio, estimulo, instante);
    // En cada cambio: si la pestaña se cierra, la sesión queda guardada hasta ahí.
    this.#guardar(id, sesion.registro(instante, Date.now()));
  }

  terminar(): void {
    this.#cancelado = true;
    if (this.#enCurso === null) return;
    const { id, sesion, soltar, pusoElBeat } = this.#enCurso;
    this.#enCurso = null;
    this.escena = null;
    this.ultima = sesion.terminar(this.#avanzarInstante(), Date.now());
    this.#guardar(id, this.ultima);
    soltar();
    if (pusoElBeat) reproductor.detener();
  }

  /** Los que escribió el usuario. Si no se pueden leer, se entrena igual con el banco. */
  async #estimulosPropios(modo: ModoDeEntrenamiento): Promise<string[]> {
    try {
      const propios = (await this.#copia.almacen?.estimulos.listar()) ?? [];
      return propios.filter(({ datos }) => datos.modo === modo).map(({ datos }) => datos.texto);
    } catch (error) {
      console.warn('No se pudieron leer los estímulos propios.', error);
      return [];
    }
  }

  async #prepararSesion(): Promise<SesionEnCurso | null> {
    const { modo, intervalo } = this;
    // Se espera después: el audio solo arranca si se pide en el mismo toque.
    const propios = this.#estimulosPropios(modo);
    const estabaSonando = reproductor.sonando;
    const { programa, soltar } =
      intervalo.unidad === 'compases'
        ? await this.#seguirCompases(intervalo.cada)
        : await this.#seguirSegundos(intervalo.cada);
    if (programa === null) return null;
    const sesion = new SesionDeEntrenamiento({
      modo,
      intervalo,
      rotacion: this.#rotaciones.de(modo, await propios),
      programa,
      iniciadaEn: Date.now(),
    });
    const pusoElBeat = !estabaSonando && reproductor.sonando;
    return { id: crypto.randomUUID(), sesion, soltar, pusoElBeat };
  }

  /** Se suscribe antes de poner el beat, para no perder su primer límite. */
  async #seguirCompases(cada: number) {
    const cambios = new CambiosPorCompases(cada);
    const soltar = reproductor.reloj.suscribir(cambios);
    this.#instante = this.#audible;
    if (!reproductor.sonando) await reproductor.reproducir();
    if (reproductor.sonando) return { programa: cambios, soltar };
    soltar();
    return { programa: null, soltar };
  }

  /** El reloj de audio avanza aunque no suene nada, pero hay que activarlo. */
  async #seguirSegundos(cada: number): Promise<{ programa: ProgramaDeCambios; soltar: () => void }> {
    await reproductor.contexto.resume();
    this.#instante = this.#audible;
    return { programa: new CambiosPorSegundos(this.#instante, cada), soltar: () => undefined };
  }

  /** Lo que se oye va detrás del reloj: la pantalla cambia con el sonido. */
  get #audible(): number {
    const { ahora, latenciaDeSalida } = reproductor.reloj;
    return ahora - latenciaDeSalida;
  }

  /** Nunca retrocede, aunque el navegador corrija su estimación de la latencia. */
  #avanzarInstante(): number {
    this.#instante = Math.max(this.#instante, this.#audible);
    return this.#instante;
  }

  #guardar(id: string, datos: DatosDeSesion | null): void {
    if (datos === null) return;
    this.#copia.anotar(`sesion ${id}`, () => ({ recurso: 'sesiones', id, datos }));
  }
}

let unico: Entrenador | null = null;

/** El mismo mientras la app esté abierta: conserva lo elegido y por dónde va cada banco. */
export function entrenadorDe(copia: CopiaLocal): Entrenador {
  unico ??= new Entrenador(copia);
  return unico;
}
