import { compasTranscurrido, entradaDeVoz, inicioDeCompasEn } from '@rhymelab/ritmo';
import type { Almacen, DatosDeToma, RegistroLocal } from '../almacen/tipos';
import { motivoDe } from '../almacen/motivo';
import type { CopiaLocal } from '../copia-local.svelte';
import { motivoDelMicrofono } from '../logica/microfono';
import {
  latenciaTotal,
  leerPreferencias,
  PREFERENCIAS_INICIALES,
  type PreferenciasDeGrabacion,
} from '../logica/preferencias-de-grabacion';
import { compararBeats, nombreDeMezcla, type ParecidoDelBeat } from '../logica/tomas';
import { loopVigente } from '../logica/transporte';
import { reproductor } from '../reproductor.svelte';
import { SEGUNDOS_MAXIMOS } from './captura';
import { descargar, exportarMezcla } from './exportar';
import {
  beatActual,
  prepararMicrofono,
  SesionDeGrabacion,
  soltarMicrofono,
} from './sesion-de-grabacion';
import { fijarVolumen, VozDeToma } from './sonidos';

export type Toma = RegistroLocal<DatosDeToma>;
export type FaseDeGrabacion =
  | 'reposo'
  /** Esperando el permiso del micrófono. */
  | 'preparando'
  | 'entrada'
  | 'grabando'
  | 'guardando'
  | 'escuchando';

const FALLO_DEL_BEAT = 'El beat no pudo sonar. Vuelve a intentarlo.';

interface GrabacionEnCurso {
  readonly sesion: SesionDeGrabacion;
  readonly letraId: string;
  readonly desfase: number;
  readonly soltarBeat: () => void;
}

interface EscuchaEnCurso {
  readonly voz: VozDeToma;
  /** `null` si suena solo la voz. */
  readonly soltarBeat: (() => void) | null;
}

/** Avisa cuando lo que suena cambia o se detiene. No cuenta lo que ya sonaba al empezar. */
function vigilarBeat(alCambiar: () => void): () => void {
  let atento = false;
  const avisar = () => {
    // El aviso llega a mitad del cambio: se espera a que el reproductor lo termine.
    if (atento) queueMicrotask(alCambiar);
  };
  const soltar = reproductor.reloj.suscribir({
    empezar: avisar,
    programar: () => undefined,
    cancelarDesde: avisar,
  });
  atento = true;
  return soltar;
}

/** Estado de la grabación y acciones sobre ella. */
export class Grabador {
  fase = $state<FaseDeGrabacion>('reposo');
  /** De la letra abierta; la más nueva primero. */
  tomas = $state.raw<readonly Toma[]>([]);
  preferencias = $state.raw<PreferenciasDeGrabacion>(PREFERENCIAS_INICIALES);
  /** Compases transcurridos de lo que se oye. */
  compas = $state(0);
  /** Pulso de la cuenta de entrada, desde 1; 0 fuera de ella. */
  pulsoDeEntrada = $state(0);
  segundosGrabados = $state(0);
  idSonando = $state<string | null>(null);
  idExportando = $state<string | null>(null);
  /** Una toma terminada que no se pudo guardar; sigue en memoria. */
  sinGuardar = $state.raw<DatosDeToma | null>(null);
  error = $state('');
  /** Resultado de la última acción. */
  aviso = $state('');

  readonly #copia: CopiaLocal;
  #letraId = $state<string | null>(null);
  #grabacion: GrabacionEnCurso | null = null;
  #escucha: EscuchaEnCurso | null = null;
  /** Cambia al cancelar: lo que estaba esperando se entera de que ya no va. */
  #intento = 0;

  constructor(copia: CopiaLocal) {
    this.#copia = copia;
  }

  // Son `get` y no `$derived`: un derivado muere con el panel que lo creó, y este objeto no.
  get puedeGuardar(): boolean {
    return this.#copia.almacen !== null;
  }

  get grabando(): boolean {
    return this.fase === 'entrada' || this.fase === 'grabando';
  }

  /** Compases que espera la letra; al escuchar una toma, los que esperó entonces. */
  get desfase(): number {
    const sonando = this.tomas.find(({ id }) => id === this.idSonando);
    return sonando?.datos.desfase ?? this.preferencias.desfases[this.#letraId ?? ''] ?? 0;
  }

  /** Punto de la pista desde donde se grabará: siempre al empezar un compás. */
  get inicioPrevisto(): number {
    const { pista, cabezal, rejilla } = reproductor;
    const desde = pista !== null && cabezal >= pista.duracion ? 0 : cabezal;
    return inicioDeCompasEn(rejilla, desde);
  }

  parecidoDe({ datos }: Toma): ParecidoDelBeat {
    return compararBeats(datos.beat, beatActual());
  }

  async iniciar(): Promise<void> {
    await this.#copia.iniciada;
    const dispositivo = await this.#copia.almacen?.leerDispositivo();
    this.preferencias = leerPreferencias(dispositivo?.grabacion);
  }

  /** Muestra las tomas de otra letra. Lo que se estaba grabando se guarda en la suya. */
  async usarLetra(letraId: string | null): Promise<void> {
    if (letraId === this.#letraId) return;
    this.salir();
    this.#letraId = letraId;
    this.tomas = [];
    await this.releerTomas();
  }

  /** Suelta el micrófono y deja todo en silencio. Una grabación en curso se guarda. */
  salir(): void {
    this.dejarDeEscuchar();
    void this.terminar();
  }

  /** Pone al día la pantalla con lo que se oye ahora. Se llama en cada cuadro. */
  mirar(): void {
    const { pista, ajustes, reloj } = reproductor;
    const loop = pista === null ? undefined : loopVigente(ajustes, pista.duracion);
    this.compas = compasTranscurrido(reproductor.posicion(), loop);

    const sesion = this.#grabacion?.sesion;
    if (sesion === undefined) return;
    const audible = reloj.ahora - reloj.latenciaDeSalida;
    const segundos = audible - sesion.inicioDelBeat;
    this.pulsoDeEntrada = segundos < 0 ? sesion.pulsoDeEntrada(audible) : 0;
    this.segundosGrabados = Math.max(0, Math.floor(segundos));
    if (segundos >= 0 && this.fase === 'entrada') this.fase = 'grabando';
    if (segundos >= SEGUNDOS_MAXIMOS) {
      void this.terminar('La toma llegó a los 10 minutos y se guardó.');
    }
  }

  async grabar(): Promise<void> {
    const letraId = this.#letraId;
    if (letraId === null || !this.puedeGuardar) return;
    this.dejarDeEscuchar();
    if (this.fase !== 'reposo') return;
    this.fase = 'preparando';
    this.error = '';
    this.aviso = '';
    this.#intento += 1;
    const intento = this.#intento;
    try {
      const sesion = await this.#abrirSesion(() => intento === this.#intento);
      if (sesion === null) return;
      const soltarBeat = vigilarBeat(
        () => void this.terminar('El beat se detuvo o cambió, así que la toma terminó ahí.'),
      );
      this.#grabacion = { sesion, letraId, desfase: this.desfase, soltarBeat };
      sesion.alPerderMicrofono(
        () => void this.terminar('El micrófono se desconectó. Se guardó lo grabado hasta ahí.'),
      );
      this.pulsoDeEntrada = 0;
      this.segundosGrabados = 0;
      this.fase = 'entrada';
    } catch (error) {
      if (intento !== this.#intento) return;
      this.fase = 'reposo';
      this.#fallar(motivoDelMicrofono(error), error);
    }
  }

  /** `null` si se canceló mientras se esperaba o si el beat no pudo sonar. */
  async #abrirSesion(sigueVigente: () => boolean): Promise<SesionDeGrabacion | null> {
    const listo = await prepararMicrofono();
    if (!sigueVigente()) {
      soltarMicrofono(listo);
      return null;
    }
    reproductor.detener();
    const sesion = await SesionDeGrabacion.empezar(listo, this.inicioPrevisto);
    if (sesion === null) {
      soltarMicrofono(listo);
      if (sigueVigente()) this.fase = 'reposo';
      this.error = reproductor.error || FALLO_DEL_BEAT;
      return null;
    }
    if (sigueVigente()) return sesion;
    sesion.cancelar();
    reproductor.detener();
    return null;
  }

  /** Durante la cuenta de entrada, cancela; después, guarda la toma. */
  async terminar(motivo = ''): Promise<void> {
    this.#intento += 1;
    const enCurso = this.#grabacion;
    if (enCurso === null) {
      if (this.fase === 'preparando') this.fase = 'reposo';
      return;
    }
    this.#grabacion = null;
    this.pulsoDeEntrada = 0;
    const { sesion, soltarBeat } = enCurso;
    const huboBeat = reproductor.reloj.ahora > sesion.inicioDelBeat;
    // Se cierra antes de esperar nada: lo que sigue al beat no es parte de la toma.
    const audio = huboBeat ? sesion.terminar() : null;
    if (audio === null) sesion.cancelar();
    soltarBeat();
    this.#pararBeat(sesion.inicioDePista);

    if (audio === null) {
      this.fase = 'reposo';
      this.aviso = 'Grabación cancelada';
      return;
    }
    this.fase = 'guardando';
    await this.#guardarGrabacion(enCurso, audio);
    if (motivo !== '' && this.error === '') this.aviso = motivo;
    this.fase = 'reposo';
  }

  async #guardarGrabacion(
    { sesion, letraId, desfase }: GrabacionEnCurso,
    grabacion: ReturnType<SesionDeGrabacion['terminar']>,
  ): Promise<void> {
    try {
      const grabado = await grabacion;
      if (grabado === null) {
        this.error = 'La toma quedó vacía. Vuelve a grabar.';
        return;
      }
      const { audio, duracionSegundos, grabadaEn, latenciaEstimada, enSilencio } = grabado;
      this.preferir({ latenciaEstimada });
      this.sinGuardar = {
        letraId,
        audio,
        duracionSegundos,
        inicioDePista: sesion.inicioDePista,
        latencia: latenciaTotal(this.preferencias),
        desfase,
        beat: sesion.beat,
        grabadaEn,
      };
      await this.guardarPendiente();
      if (enSilencio) {
        this.error =
          'La toma quedó en silencio. Revisa que el micrófono no esté silenciado y que sea el correcto.';
      }
    } catch (error) {
      this.#fallar('No se pudo terminar la toma.', error);
    }
  }

  /** Guarda la toma que espera en memoria. Si falla, sigue ahí para reintentar. */
  async guardarPendiente(): Promise<void> {
    const datos = this.sinGuardar;
    if (datos === null) return;
    await this.#conAlmacen('No se pudo guardar la toma.', async (almacen) => {
      if ((await almacen.letras.leer(datos.letraId)) === undefined) {
        this.sinGuardar = null;
        throw new Error('Su letra se borró.');
      }
      await almacen.tomas.guardar(crypto.randomUUID(), datos);
      this.sinGuardar = null;
      this.aviso = 'Toma guardada';
    });
  }

  descartarPendiente(): void {
    this.sinGuardar = null;
    this.error = '';
    this.aviso = 'Toma descartada';
  }

  /** Suena con el beat. Si la pista ya no es la misma, suena solo la voz. */
  async escuchar(toma: Toma): Promise<void> {
    this.dejarDeEscuchar();
    if (this.fase !== 'reposo') return;
    const parecido = this.parecidoDe(toma);
    const { audio: archivo } = toma.datos;
    if (parecido === 'otrosAjustes' || archivo === null) return;
    this.fase = 'escuchando';
    this.idSonando = toma.id;
    this.error = '';
    this.#intento += 1;
    const intento = this.#intento;
    try {
      const { contexto } = reproductor;
      await contexto.resume();
      const audio = await contexto.decodeAudioData(await archivo.arrayBuffer());
      if (intento !== this.#intento) return;
      const conBeat = parecido === 'igual';
      const inicio = conBeat ? await this.#ponerBeat(toma) : contexto.currentTime;
      if (intento !== this.#intento) {
        if (conBeat && inicio !== null) reproductor.detener();
        return;
      }
      if (inicio === null) throw new Error(reproductor.error || FALLO_DEL_BEAT);
      this.#sonarVoz(audio, toma, inicio, conBeat);
    } catch (error) {
      if (intento !== this.#intento) return;
      this.dejarDeEscuchar();
      this.#fallar(`No se pudo escuchar la toma. ${motivoDe(error)}`, error);
    }
  }

  #ponerBeat({ datos }: Toma): Promise<number | null> {
    reproductor.detener();
    fijarVolumen(reproductor.salida, this.preferencias.volumenDeBeat);
    return reproductor.reproducir({ desde: datos.inicioDePista });
  }

  #sonarVoz(audio: AudioBuffer, { datos }: Toma, inicio: number, conBeat: boolean): void {
    const { latencia } = datos;
    const voz = new VozDeToma(reproductor.contexto, audio, this.preferencias.volumenDeVoz);
    const entrada = entradaDeVoz({ inicioDeCaptura: inicio, inicioDelBeat: inicio, latencia });
    voz.sonar(inicio, entrada, () => this.dejarDeEscuchar());
    const soltarBeat = conBeat ? vigilarBeat(() => this.dejarDeEscuchar()) : null;
    this.#escucha = { voz, soltarBeat };
  }

  dejarDeEscuchar(): void {
    if (this.fase !== 'escuchando') return;
    this.#intento += 1;
    const sonando = this.tomas.find(({ id }) => id === this.idSonando);
    const { voz, soltarBeat = null } = this.#escucha ?? {};
    this.#escucha = null;
    voz?.callar();
    soltarBeat?.();
    if (soltarBeat !== null) this.#pararBeat(sonando?.datos.inicioDePista ?? 0);
    fijarVolumen(reproductor.salida, 1);
    this.idSonando = null;
    this.fase = 'reposo';
  }

  /** Vuelve al punto de partida, para repetir desde el mismo compás. */
  #pararBeat(inicioDePista: number): void {
    reproductor.detener();
    reproductor.saltar(inicioDePista);
  }

  /** Pone el reproductor como estaba al grabar la toma. */
  volverAlBeatDe({ datos }: Toma): void {
    reproductor.ajustar(datos.beat.ajustes);
    this.aviso = 'El beat volvió a como estaba en la toma';
  }

  async exportar(toma: Toma, titulo: string): Promise<void> {
    if (this.idExportando !== null) return;
    this.idExportando = toma.id;
    this.error = '';
    try {
      const { volumenDeVoz, volumenDeBeat } = this.preferencias;
      const mezcla = await exportarMezcla(toma.datos, {
        pista: toma.datos.beat.pista === null ? null : reproductor.audioDePista,
        frecuencia: reproductor.contexto.sampleRate,
        volumenDeVoz,
        volumenDeBeat,
      });
      descargar(mezcla, nombreDeMezcla(titulo, toma.datos.grabadaEn));
      this.aviso = 'Mezcla exportada';
    } catch (error) {
      this.#fallar(`No se pudo exportar la mezcla. ${motivoDe(error)}`, error);
    } finally {
      this.idExportando = null;
    }
  }

  /** Devuelve si se pudo. */
  borrar(id: string): Promise<boolean> {
    if (this.idSonando === id) this.dejarDeEscuchar();
    return this.#conAlmacen('No se pudo borrar la toma.', async (almacen) => {
      await almacen.tomas.borrar(id);
      this.aviso = 'Toma borrada';
    });
  }

  /** Corrige una toma ya grabada con la latencia calibrada después. */
  async usarLatenciaActual({ id }: Toma): Promise<void> {
    if (this.idSonando === id) this.dejarDeEscuchar();
    const latencia = latenciaTotal(this.preferencias);
    await this.#conAlmacen('No se pudo corregir la toma.', async (almacen) => {
      await almacen.tomas.modificar(id, (datos) => ({ ...datos, latencia }));
      this.aviso = 'Latencia de la toma corregida';
    });
  }

  /** Cambia algo propio de este dispositivo y lo recuerda. */
  preferir(cambios: Partial<PreferenciasDeGrabacion>): void {
    this.preferencias = { ...this.preferencias, ...cambios };
    const { volumenDeVoz, volumenDeBeat } = this.preferencias;
    if (this.fase === 'escuchando') {
      this.#escucha?.voz.fijarVolumen(volumenDeVoz);
      fijarVolumen(reproductor.salida, volumenDeBeat);
    }
    this.#copia.almacen
      ?.recordar({ grabacion: this.preferencias })
      .catch((error: unknown) => console.warn('No se pudo recordar la grabación.', error));
  }

  fijarDesfase(desfase: number): void {
    if (this.#letraId === null) return;
    this.preferir({ desfases: { ...this.preferencias.desfases, [this.#letraId]: desfase } });
  }

  async #conAlmacen(
    fallo: string,
    tarea: (almacen: Almacen) => Promise<void>,
  ): Promise<boolean> {
    this.error = '';
    try {
      const { almacen } = this.#copia;
      if (almacen === null) throw new Error('La copia local no está disponible.');
      await tarea(almacen);
      await this.releerTomas();
      this.#copia.alCambiarArchivos();
      return true;
    } catch (error) {
      this.#fallar(`${fallo} ${motivoDe(error)}`, error);
      return false;
    }
  }

  /** También cuando llegan de otro dispositivo. */
  async releerTomas(): Promise<void> {
    const letraId = this.#letraId;
    const todas = (await this.#copia.almacen?.tomas.listar()) ?? [];
    if (letraId !== this.#letraId) return;
    const tomas = todas
      .filter(({ datos }) => datos.letraId === letraId)
      .toSorted((una, otra) => otra.datos.grabadaEn.localeCompare(una.datos.grabadaEn));
    // Si se borró en otro dispositivo, su botón para detenerla desaparece con ella.
    if (!tomas.some(({ id }) => id === this.idSonando)) this.dejarDeEscuchar();
    this.tomas = tomas;
  }

  #fallar(mensaje: string, error: unknown): void {
    this.error = mensaje;
    console.error(mensaje, error);
  }
}

let unico: Grabador | null = null;

/** El mismo mientras la app esté abierta: una toma sin guardar no se pierde al cerrar la vista. */
export async function grabadorDe(copia: CopiaLocal): Promise<Grabador> {
  if (unico !== null) return unico;
  unico = new Grabador(copia);
  await unico.iniciar();
  return unico;
}
