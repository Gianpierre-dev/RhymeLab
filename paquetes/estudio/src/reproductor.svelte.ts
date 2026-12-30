import {
  detectarTempo,
  posicionEn,
  registrarPulsacion,
  TAP_VACIO,
  type DeteccionDeTempo,
  type TapTempo,
} from '@rhymelab/ritmo';
import type { DatosDePista, RejillaDePista } from './almacen/tipos';
import { exponerReproductor } from './audio/diagnostico';
import { MotorDeAudio } from './audio/motor';
import { esArchivoDeAudio, mezclarAMono } from './logica/entradas-del-reproductor';
import type { OyenteDeRitmo, PosicionMusical } from './logica/planificador';
import {
  AJUSTES_DE_RITMO_INICIALES,
  bpmDesdeTap,
  crearTramo,
  inicioDelTransporte,
  necesitaEstirar,
  rejillaDe,
  reubicar,
  type AjustesDeRitmo,
} from './logica/transporte';

export interface Pista {
  readonly nombre: string;
  readonly duracion: number;
  /** Mezcla mono, para dibujarla y detectar su tempo. */
  readonly muestras: Float32Array;
}

/** Lo que comparten el reproductor, el entrenador y la grabación. */
export interface RelojCompartido {
  /** `AudioContext.currentTime`. */
  readonly ahora: number;
  /** Segundos que tarda en oírse lo que suena en `ahora`. */
  readonly latenciaDeSalida: number;
  /** `null` si no suena nada. */
  posicion(instante?: number): PosicionMusical | null;
  suscribir(oyente: OyenteDeRitmo): () => void;
}

/** Cómo empezar a sonar. Por defecto, cuanto antes y desde el cabezal. */
export interface Arranque {
  /** Punto de la pista, en segundos. */
  readonly desde?: number;
  /** Segundos de silencio antes de empezar. */
  readonly espera?: number;
}

/** Se entera de lo que hay que guardar de la pista. */
export interface OyenteDePista {
  alCargar(archivo: File, rejilla: RejillaDePista, duracionSegundos: number): void;
  /** Cambió la rejilla de la pista cargada. */
  alAjustar(rejilla: RejillaDePista): void;
  alQuitar(): void;
}

/** Estado del reproductor y acciones sobre él. */
export class Reproductor {
  ajustes = $state.raw<AjustesDeRitmo>(AJUSTES_DE_RITMO_INICIALES);
  pista = $state.raw<Pista | null>(null);
  sonando = $state(false);
  cargandoPista = $state(false);
  cargandoEstirador = $state(false);
  /** Punto de la pista desde donde se reproducirá. Solo importa si no está sonando. */
  cabezal = $state(0);
  /** Tempo detectado que el usuario todavía no confirma. */
  propuesta = $state.raw<DeteccionDeTempo | null>(null);
  error = $state('');
  /** Resultado de la última acción, para lectores de pantalla. */
  aviso = $state('');
  oyente: OyenteDePista | null = null;

  readonly rejilla = $derived(rejillaDe(this.ajustes, this.pista !== null));
  readonly #duracion = $derived(this.pista?.duracion ?? null);

  readonly #motor = new MotorDeAudio(() => this.#terminar());
  #frecuencia = 0;
  #tap: TapTempo = TAP_VACIO;
  #activando = false;

  readonly reloj: RelojCompartido;

  constructor() {
    const motor = this.#motor;
    const { planificador } = motor;
    this.reloj = {
      get ahora() {
        return planificador.ahora;
      },
      get latenciaDeSalida() {
        return motor.latenciaDeSalida;
      },
      posicion: (instante) => planificador.posicion(instante),
      suscribir: (oyente) => planificador.suscribir(oyente),
    };
    if (import.meta.env.DEV) exponerReproductor(this);
  }

  /** Para conectar otras fuentes al mismo reloj. Se pide tras un gesto del usuario. */
  get contexto(): AudioContext {
    return this.#motor.contexto;
  }

  /** Todo lo que suena en el reproductor, antes de salir a los parlantes. */
  get salida(): GainNode {
    return this.#motor.salida;
  }

  /** El audio de la pista cargada, sin velocidad ni tono; `null` con el beat sintetizado. */
  get audioDePista(): AudioBuffer | null {
    return this.#motor.pista;
  }

  /** Lo que se oye en este momento o, en reposo, el punto donde está el cabezal. */
  posicion(): PosicionMusical {
    const audible = this.reloj.posicion(this.reloj.ahora - this.reloj.latenciaDeSalida);
    if (audible !== null) return audible;
    return { ...posicionEn(this.rejilla, this.cabezal), tiempoDePista: this.cabezal, vueltas: 0 };
  }

  /** Devuelve el instante del reloj de audio en que empieza; `null` si no se pudo. */
  async reproducir({ desde, espera = 0 }: Arranque = {}): Promise<number | null> {
    if (this.sonando || this.#activando || this.cargandoPista) return null;
    this.#activando = true;
    this.error = '';
    try {
      await this.#motor.activar();
      if (this.#faltaEstirador()) await this.#prepararEstirador();
      if (this.#duracion !== null && this.cabezal >= this.#duracion) this.cabezal = 0;
      const instante = this.#proximoInstante() + espera;
      this.#sonarDesde(desde ?? this.cabezal, instante);
      this.sonando = true;
      return instante;
    } catch (error) {
      this.#fallar('No se pudo iniciar el audio. Revisa la salida de sonido.', error);
      return null;
    } finally {
      this.#activando = false;
    }
  }

  /** La pista queda donde iba; el beat vuelve a su primer golpe. */
  detener(): void {
    if (!this.sonando) return;
    const { tiempoDePista } = this.posicion();
    this.cabezal = this.pista === null ? 0 : tiempoDePista;
    this.sonando = false;
    this.#motor.detener();
  }

  volverAlInicio(): void {
    this.saltar(inicioDelTransporte(this.ajustes, this.#duracion));
  }

  saltar(tiempo: number): void {
    const destino = Math.max(0, Math.min(tiempo, this.#duracion ?? tiempo));
    if (this.sonando) this.#sonarDesde(destino, this.#proximoInstante());
    else this.cabezal = destino;
  }

  ajustar(cambios: Partial<AjustesDeRitmo>): void {
    this.ajustes = { ...this.ajustes, ...cambios };
    const cambiaLaRejilla = 'bpm' in cambios || 'compas' in cambios || 'primerTiempo' in cambios;
    if (this.pista !== null && cambiaLaRejilla) this.oyente?.alAjustar(this.#rejillaDePista);
    void this.#aplicarEnMarcha();
  }

  /** La rejilla cambió en otro dispositivo: ya está guardada. */
  recibirRejilla({ bpm, compas, primerTiempo }: RejillaDePista): void {
    this.ajustes = { ...this.ajustes, bpm, compas, primerTiempo };
    void this.#aplicarEnMarcha();
  }

  marcarPrimerTiempo(tiempo: number): void {
    this.ajustar({ primerTiempo: tiempo });
    this.aviso = 'Primer tiempo marcado';
  }

  /** `instante` en segundos de cualquier reloj constante. */
  pulsarTempo(instante: number): void {
    this.#tap = registrarPulsacion(this.#tap, instante);
    const bpm = bpmDesdeTap(this.#tap, this.sonando ? this.ajustes.velocidad : 1);
    if (bpm !== undefined) this.ajustar({ bpm });
  }

  async cargarPista(archivo: File): Promise<void> {
    if (!esArchivoDeAudio(archivo.name)) {
      this.error = `«${archivo.name}» no se puede cargar. Elige un archivo .mp3, .wav u .ogg.`;
      return;
    }
    if (!(await this.#abrirPista(archivo, archivo.name))) return;
    this.aviso = `Pista cargada: ${archivo.name}`;
    this.oyente?.alCargar(archivo, this.#rejillaDePista, this.#duracion ?? 0);
    this.detectar();
  }

  /** Vuelve a poner una pista guardada, con la rejilla que tenía. Devuelve si se pudo. */
  async restaurarPista(pista: DatosDePista): Promise<boolean> {
    const { archivo, nombre, bpm, compas, primerTiempo } = pista;
    if (archivo === null || !(await this.#abrirPista(archivo, nombre))) return false;
    this.ajustes = { ...this.ajustes, bpm, compas, primerTiempo };
    return true;
  }

  /** Devuelve si se pudo leer. */
  async #abrirPista(archivo: Blob, nombre: string): Promise<boolean> {
    this.detener();
    this.error = '';
    this.cargandoPista = true;
    try {
      this.#usarPista(nombre, await this.#motor.decodificar(await archivo.arrayBuffer()));
      return true;
    } catch (error) {
      this.#fallar(`No se pudo leer «${nombre}». Puede estar dañado.`, error);
      return false;
    } finally {
      this.cargandoPista = false;
    }
  }

  get #rejillaDePista(): RejillaDePista {
    const { bpm, compas, primerTiempo } = this.ajustes;
    return { bpm, compas, primerTiempo };
  }

  quitarPista(): void {
    this.detener();
    this.#motor.usarPista(null);
    this.pista = null;
    this.propuesta = null;
    this.#reiniciarAjustesDePista();
    this.aviso = 'Pista quitada';
    this.oyente?.alQuitar();
  }

  detectar(): void {
    if (this.pista === null) return;
    this.error = '';
    this.propuesta = detectarTempo(this.pista.muestras, this.#frecuencia) ?? null;
    if (this.propuesta === null) {
      this.error = 'No se encontró un tempo claro. Escribe el BPM o usa Tap Tempo.';
    }
  }

  confirmarPropuesta(): void {
    if (this.propuesta === null) return;
    const { bpm, primerTiempo } = this.propuesta;
    this.ajustar({ bpm, primerTiempo });
    this.propuesta = null;
    this.aviso = 'Tempo confirmado';
  }

  #usarPista(nombre: string, buffer: AudioBuffer): void {
    const canales = Array.from({ length: buffer.numberOfChannels }, (_, canal) =>
      buffer.getChannelData(canal),
    );
    this.#motor.usarPista(buffer);
    this.#frecuencia = buffer.sampleRate;
    this.#reiniciarAjustesDePista();
    this.pista = { nombre, duracion: buffer.duration, muestras: mezclarAMono(canales) };
    this.propuesta = null;
  }

  #reiniciarAjustesDePista(): void {
    const { primerTiempo, loopActivo, loop, velocidad, tono } = AJUSTES_DE_RITMO_INICIALES;
    this.ajustes = { ...this.ajustes, primerTiempo, loopActivo, loop, velocidad, tono };
    this.cabezal = 0;
  }

  #estirando(): boolean {
    return this.pista !== null && necesitaEstirar(this.ajustes);
  }

  #faltaEstirador(): boolean {
    return this.#estirando() && !this.#motor.estiradorListo;
  }

  #proximoInstante(): number {
    return this.#motor.proximoInstante(this.#estirando());
  }

  #sonarDesde(pista: number, instante: number): void {
    const origen = { reproduccion: instante, pista };
    this.#motor.reproducir(crearTramo(this.ajustes, this.#duracion, origen));
  }

  /** Lo que suena toma los ajustes nuevos sin perder su lugar. */
  async #aplicarEnMarcha(): Promise<void> {
    if (!this.sonando) return;
    // Si ya está listo no se espera: el cambio se aplica en el acto.
    if (this.#faltaEstirador()) await this.#prepararEstirador();
    const instante = this.#proximoInstante();
    const { planificador } = this.#motor;
    const posicion = planificador.posicion(instante);
    const anterior = planificador.rejilla;
    if (posicion === null || anterior === null) return;

    const hayPista = this.pista !== null;
    this.#sonarDesde(
      reubicar(anterior, this.rejilla, hayPista, posicion.tiempoDePista),
      instante,
    );
  }

  async #prepararEstirador(): Promise<void> {
    this.cargandoEstirador = true;
    try {
      await this.#motor.prepararEstirador();
    } catch (error) {
      // La pista sigue disponible como es.
      this.ajustes = { ...this.ajustes, velocidad: 1, tono: 0 };
      this.#fallar('No se pudo cargar el cambio de velocidad y tono.', error);
    } finally {
      this.cargandoEstirador = false;
    }
  }

  #terminar(): void {
    this.detener();
    this.cabezal = 0;
  }

  #fallar(mensaje: string, error: unknown): void {
    this.error = mensaje;
    console.error(mensaje, error);
  }
}

/** Uno solo para toda la app: el entrenador y la grabación usan su `reloj`. */
export const reproductor = new Reproductor();
