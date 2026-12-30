import type { EditorState } from '@codemirror/state';
import {
  ID_DE_AJUSTES,
  type DatosDeAjuste,
  type DatosDeEstimulo,
  type DatosDeLibreta,
} from '@rhymelab/contratos';
import type { PalabraPronunciada } from '@rhymelab/motor';
import { abrirAlmacen, nombreDeLaBase } from './almacen/almacen-indexeddb';
import {
  aplicarORecuperar,
  type Escritura,
  type LugarDeLaEscritura,
} from './almacen/escrituras';
import { fusionarAjustes, fusionarLibretas, sonIguales } from './almacen/fusion';
import { GuardadoConEspera, type EstadoDeGuardado } from './almacen/guardado';
import { motivoDe, RegistroAusente } from './almacen/motivo';
import {
  apartarEscrituras,
  depositoDelNavegador,
  rescatarEscrituras,
} from './almacen/rescate';
import type { Almacen, DatosDePista, Novedad } from './almacen/tipos';
import { leerPorTrasladar } from './cuenta/cuenta-guardada';
import { letraDeEstreno, LIBRETA_DE_ESTRENO } from './cuenta/estreno';
import { campoCorrecciones } from './editor/estado';
import type { Estudio, OyenteDeEstudio } from './estudio.svelte';
import type { Ajustes } from './logica/ajustes';
import {
  ajustesDeDatos,
  contenidoDeLetra,
  correccionesDe,
  datosDeAjustes,
  datosDePronunciaciones,
  leerVista,
} from './logica/conversion';
import { SIN_CORRECCIONES } from './logica/correcciones';
import { LETRA_DE_EJEMPLO } from './logica/letra-de-ejemplo';
import type { Vista } from './logica/vista';

export interface ResumenDeLibreta {
  readonly id: string;
  readonly nombre: string;
}

export interface ResumenDeLetra {
  readonly id: string;
  readonly libretaId: string;
  readonly titulo: string;
  /** Lo que se escribió aquí mientras la original cambiaba en otro dispositivo. */
  readonly esCopia: boolean;
}

/** Algo que hizo la sincronización y conviene saber, sin interrumpir. */
export interface AvisoDeNovedad {
  readonly texto: string;
  /** Letra que conviene poder abrir desde el aviso. */
  readonly verLetra?: { readonly id: string; readonly etiqueta: string };
}

/** Se entera de lo que otro dispositivo hizo con las pistas. `null`: la eliminó. */
export interface OyenteDePistaRemota {
  recibir(id: string, datos: DatosDePista | null): void;
  /** Otra pestaña escribió: puede haber cambiado cualquiera. */
  releer(): Promise<void>;
}

const ESPERA = 600;
const ESPERA_MAXIMA = 4_000;

const enOrden = (uno: string, otro: string) =>
  uno.localeCompare(otro, 'es', { numeric: true, sensitivity: 'base' });

/** Une la app con el almacén: recupera al abrir, guarda solo y lleva libretas y letras. */
export class CopiaLocal implements OyenteDeEstudio {
  /** `sinCopia`: el navegador no deja guardar; se puede escribir, pero no queda. */
  fase = $state<'abriendo' | 'lista' | 'sinCopia'>('abriendo');
  guardado = $state.raw<EstadoDeGuardado>({ fase: 'guardado' });
  libretas = $state.raw<readonly ResumenDeLibreta[]>([]);
  letras = $state.raw<readonly ResumenDeLetra[]>([]);
  idAbierta = $state.raw<string | null>(null);
  error = $state('');
  /** Resultado de la última acción, para lectores de pantalla. */
  aviso = $state('');
  novedad = $state.raw<AvisoDeNovedad | null>(null);
  /** Sube cada vez que llegan sesiones o estímulos: quien los muestra debe volver a leerlos. */
  novedadesDeEntrenamiento = $state(0);
  /** Lo mismo para las pistas y las tomas, también si cambian aquí. */
  novedadesDeArchivos = $state(0);
  /** La que está en el reproductor. */
  idDePistaAbierta = $state.raw<string | null>(null);

  readonly letraAbierta = $derived(this.letras.find(({ id }) => id === this.idAbierta));
  readonly libretaAbierta = $derived(
    this.libretas.find(({ id }) => id === this.letraAbierta?.libretaId),
  );

  /** Se cumple cuando ya se recuperó todo, o se supo que no se puede. */
  readonly iniciada: Promise<void>;
  almacen: Almacen | null = null;
  /** Al ingresar algo se cortó y no se pudo resolver: esta base no debe sincronizarse todavía. */
  faltaTrasladar = false;
  /** Se guardó algo que escribió el usuario. */
  alGuardar: () => void = () => {};
  oyenteDePista: OyenteDePistaRemota | null = null;

  readonly #estudio: Estudio;
  readonly #cuentaId: string | null;
  readonly #deposito = depositoDelNavegador();
  readonly #pestana = crypto.randomUUID();
  readonly #escrituras = new GuardadoConEspera<Escritura>({
    espera: ESPERA,
    esperaMaxima: ESPERA_MAXIMA,
    escribir: (escritura) => this.#escribir(escritura),
    alCambiar: (estado) => {
      this.guardado = estado;
      if (estado.fase === 'guardado') this.alGuardar();
    },
  });
  /** Dónde iba cada letra y cada libreta que se vio, por si otra pestaña la borra mientras se edita. */
  #lugares: Readonly<Record<string, LugarDeLaEscritura | undefined>> = {};
  #ajustesGuardados: Ajustes;
  #vistaGuardada: Vista;
  /** Para que, al abrir dos letras seguidas, gane la última. */
  #ultimaApertura = 0;

  /** `cuentaId` decide qué base se abre; `null` es la de quien no tiene cuenta. */
  constructor(estudio: Estudio, cuentaId: string | null) {
    this.#estudio = estudio;
    this.#cuentaId = cuentaId;
    this.#ajustesGuardados = estudio.ajustes;
    this.#vistaGuardada = estudio.vista;
    this.iniciada = this.#iniciar();
  }

  get conCuenta(): boolean {
    return this.#cuentaId !== null;
  }

  /** El usuario agregó, cambió o quitó una pista o una toma, ya guardada. */
  alCambiarArchivos(): void {
    this.novedadesDeArchivos += 1;
    this.alGuardar();
  }

  async #iniciar(): Promise<void> {
    try {
      const almacen = await abrirAlmacen({
        nombre: nombreDeLaBase(this.#cuentaId),
        alEncontrarDano: (recurso, id, motivo) =>
          console.warn(`Se omitió un registro dañado de ${recurso} (${id}): ${motivo}`),
      });
      if (this.#cuentaId !== null) await this.#terminarIngreso(almacen, this.#cuentaId);
      this.almacen = almacen;
      if (this.#deposito !== null) {
        await rescatarEscrituras(this.#deposito, almacen, this.#cuentaId);
      }
      // En una cuenta, antes hay que ver qué trae.
      if (this.#cuentaId === null) await this.#estrenar(almacen);
      const { letraAbierta, vista } = await almacen.leerDispositivo();
      await this.#recuperarAjustes(almacen, vista);
      await this.#actualizarListas(almacen);
      await this.#abrirAlguna(letraAbierta);
      this.#estudio.oyente = this;
      this.fase = 'lista';
    } catch (error) {
      console.error('No se pudo abrir la copia local.', error);
      this.almacen = null;
      this.#estudio.abrir({
        texto: LETRA_DE_EJEMPLO,
        correcciones: SIN_CORRECCIONES,
        pronunciaciones: [],
      });
      this.fase = 'sinCopia';
    }
  }

  /** Si el ingreso a esta cuenta se cortó, lo termina o deshace. Casi nunca hace falta. */
  async #terminarIngreso(almacen: Almacen, cuentaId: string): Promise<void> {
    const deposito = this.#deposito;
    if (deposito === null) return;
    try {
      const estaPedido = leerPorTrasladar(deposito) !== null;
      if (!estaPedido && !(await almacen.hayTrasladoSinTerminar())) return;
      const { resolverTraslado } = await import('./cuenta/apertura');
      await resolverTraslado(almacen, deposito, cuentaId);
    } catch (error) {
      this.faltaTrasladar = true;
      this.informar('No se pudo terminar de pasar tus letras a la cuenta.', error);
    }
  }

  async #escribir(escritura: Escritura): Promise<void> {
    const lugar = this.#lugares[escritura.id] ?? {};
    try {
      const desenlace = await aplicarORecuperar(this.almacen, escritura, lugar);
      if (desenlace === 'recuperada') await this.#anunciarRecuperada(lugar);
    } catch (error) {
      if (escritura.recurso !== 'pistas' || !(error instanceof RegistroAusente)) throw error;
      // Sin la pista no hay nada que ajustar: insistir dejaría el guardado en error para siempre.
      this.informar('No se guardó la rejilla de la pista.', error);
    }
    if (escritura.recurso === 'pistas') this.novedadesDeArchivos += 1;
  }

  async #anunciarRecuperada({ letra, libreta }: LugarDeLaEscritura): Promise<void> {
    if (this.almacen !== null) await this.#actualizarListas(this.almacen);
    const nombre = letra?.titulo ?? libreta?.nombre ?? '';
    this.novedad = {
      texto: `«${nombre}» se había borrado en otra pestaña o en otro dispositivo. Se conservó porque seguiste escribiendo aquí.`,
    };
  }

  async #estrenar(almacen: Almacen): Promise<void> {
    if (!(await almacen.estaPorEstrenar())) return;
    const libretaId = crypto.randomUUID();
    await almacen.libretas.guardar(libretaId, LIBRETA_DE_ESTRENO);
    await almacen.letras.guardar(crypto.randomUUID(), letraDeEstreno(libretaId));
  }

  async #recuperarAjustes(almacen: Almacen, vista: unknown): Promise<void> {
    const registro = await almacen.ajustes.leer(ID_DE_AJUSTES);
    if (registro !== undefined) this.#ajustesGuardados = ajustesDeDatos(registro.datos);
    this.#vistaGuardada = leerVista(vista);
    this.#estudio.ajustes = this.#ajustesGuardados;
    this.#estudio.vista = this.#vistaGuardada;
  }

  async #actualizarListas(almacen: Almacen): Promise<void> {
    const libretas = await almacen.libretas.listar();
    const letras = await almacen.letras.listar();
    this.libretas = libretas
      .map(({ id, datos: { nombre } }) => ({ id, nombre }))
      .toSorted((una, otra) => enOrden(una.nombre, otra.nombre));
    this.letras = letras
      .map(({ id, datos: { libretaId, titulo, copiaDe } }) => ({
        id,
        libretaId,
        titulo,
        esCopia: copiaDe !== null,
      }))
      .toSorted((una, otra) => enOrden(una.titulo, otra.titulo));
    this.#recordarLugares();
  }

  #recordarLugares(): void {
    const lugares = { ...this.#lugares };
    for (const { id, nombre } of this.libretas) lugares[id] = { libreta: { nombre } };
    for (const { id, libretaId, titulo } of this.letras) {
      const libreta = lugares[libretaId]?.libreta;
      lugares[id] = { letra: { libretaId, titulo }, ...(libreta && { libreta }) };
    }
    this.#lugares = lugares;
  }

  /** La preferida, o la primera que se pueda abrir. Si no hay ninguna, queda sin letra. */
  async #abrirAlguna(preferida?: string, libretaId?: string): Promise<void> {
    const deLaLibreta = this.letras.filter((letra) => letra.libretaId === libretaId);
    const candidatas = [preferida, ...[...deLaLibreta, ...this.letras].map(({ id }) => id)];
    for (const id of candidatas) {
      if (id !== undefined && (await this.#mostrar(id))) return;
    }
    this.idAbierta = null;
    this.#estudio.abrir({ texto: '', correcciones: SIN_CORRECCIONES, pronunciaciones: [] });
  }

  async #mostrar(id: string): Promise<boolean> {
    const { almacen } = this;
    if (almacen === null) return false;
    this.#ultimaApertura += 1;
    const apertura = this.#ultimaApertura;
    const letra = await almacen.letras.leer(id);
    const libreta = letra && (await almacen.libretas.leer(letra.datos.libretaId));
    if (letra === undefined || libreta === undefined) return false;
    if (apertura !== this.#ultimaApertura) return true;

    this.idAbierta = id;
    this.#estudio.abrir({
      texto: letra.datos.texto,
      correcciones: correccionesDe(letra.datos),
      pronunciaciones: libreta.datos.pronunciaciones,
    });
    await almacen.recordar({ letraAbierta: id });
    return true;
  }

  alEditar(estado: EditorState): void {
    const id = this.idAbierta;
    if (id === null) return;
    this.anotar(`letra ${id}`, () => ({
      recurso: 'letras',
      id,
      contenido: contenidoDeLetra(estado.doc.toString(), estado.field(campoCorrecciones)),
    }));
  }

  alPronunciar(pronunciaciones: readonly PalabraPronunciada[]): void {
    const id = this.libretaAbierta?.id;
    if (id === undefined) return;
    this.anotar(`libreta ${id}`, () => ({
      recurso: 'libretas',
      id,
      pronunciaciones: datosDePronunciaciones(pronunciaciones),
    }));
  }

  /** Se puede llamar siempre: solo guarda lo que cambió. */
  anotarAjustes(ajustes: Ajustes, vista: Vista): void {
    if (this.almacen === null || this.fase !== 'lista') return;
    if (ajustes !== this.#ajustesGuardados) {
      this.#ajustesGuardados = ajustes;
      this.anotar('ajustes', () => ({
        recurso: 'ajustes',
        id: ID_DE_AJUSTES,
        datos: datosDeAjustes(ajustes),
      }));
    }
    if (vista !== this.#vistaGuardada) {
      this.#vistaGuardada = vista;
      this.almacen
        .recordar({ vista })
        .catch((error: unknown) => console.warn('No se pudo recordar la vista.', error));
    }
  }

  /**
   * Deja una escritura en espera, protegida si se cierra la pestaña. Sin copia local no se anota
   * nada, y la app lo dice todo el tiempo (`sinCopia`).
   */
  anotar(clave: string, crear: () => Escritura): void {
    if (this.almacen !== null) this.#escrituras.anotar(clave, crear);
  }

  /** La pestaña puede cerrarse sin otro aviso: lo pendiente queda a salvo en el acto. */
  asegurar(): void {
    const deposito = this.#deposito;
    if (deposito === null) return;
    const apartar = () =>
      apartarEscrituras(
        deposito,
        this.#pestana,
        this.#escrituras.pendientes,
        Date.now(),
        this.#cuentaId,
      );
    apartar();
    if (this.#escrituras.pendientes.length > 0) void this.#escrituras.vaciar().then(apartar);
  }

  reintentar(): void {
    void this.#escrituras.vaciar();
  }

  /** Devuelve si la letra quedó abierta. */
  async abrir(id: string): Promise<boolean> {
    if (id === this.idAbierta) return true;
    return this.#intentar('No se pudo abrir la letra.', () =>
      this.#escrituras.enExclusiva(async () => {
        this.#exigirGuardado();
        if (!(await this.#mostrar(id))) throw new Error('No se puede leer esa letra.');
        this.aviso = `Letra abierta: ${this.letraAbierta?.titulo ?? ''}`;
      }),
    );
  }

  #exigirGuardado(): void {
    if (this.guardado.fase === 'error') {
      throw new Error('Hay cambios sin guardar en la letra actual.');
    }
  }

  /** Falla si algo no se pudo guardar. */
  guardarTodo(): Promise<void> {
    return this.conTodoGuardado(() => Promise.resolve());
  }

  /** Corre la tarea con todo escrito y sin que nada se escriba mientras tanto. */
  conTodoGuardado(tarea: (almacen: Almacen) => Promise<void>): Promise<void> {
    return this.#escrituras.enExclusiva(async () => {
      this.#exigirGuardado();
      if (this.almacen !== null) await tarea(this.almacen);
    });
  }

  crearLibreta(nombre: string): Promise<boolean> {
    return this.#cambiarLista('No se pudo crear la libreta.', 'Libreta creada', (almacen) =>
      almacen.libretas.guardar(crypto.randomUUID(), { nombre, pronunciaciones: [] }),
    );
  }

  async crearLetra(libretaId: string, titulo: string): Promise<boolean> {
    const id = crypto.randomUUID();
    const creada = await this.#cambiarLista('No se pudo crear la letra.', 'Letra creada', (almacen) =>
      almacen.letras.guardar(id, {
        libretaId,
        titulo,
        copiaDe: null,
        ...contenidoDeLetra('', SIN_CORRECCIONES),
      }),
    );
    return creada && this.abrir(id);
  }

  renombrarLibreta(id: string, nombre: string): Promise<boolean> {
    return this.#cambiarLista('No se pudo renombrar la libreta.', 'Libreta renombrada', (almacen) =>
      almacen.libretas.modificar(id, (datos) => ({ ...datos, nombre })),
    );
  }

  renombrarLetra(id: string, titulo: string): Promise<boolean> {
    return this.#cambiarLista('No se pudo renombrar la letra.', 'Letra renombrada', (almacen) =>
      almacen.letras.modificar(id, (datos) => ({
        ...datos,
        titulo,
        // Con título propio deja de ser una copia en conflicto: el usuario ya decidió qué es.
        copiaDe: null,
      })),
    );
  }

  async borrarLibreta(id: string): Promise<boolean> {
    const susLetras = this.letras.filter(({ libretaId }) => libretaId === id);
    const borrada = await this.#cambiarLista(
      'No se pudo borrar la libreta.',
      'Libreta borrada',
      (almacen) => almacen.libretas.borrar(id),
    );
    if (borrada) {
      this.#escrituras.descartar(`libreta ${id}`);
      for (const letra of susLetras) this.#escrituras.descartar(`letra ${letra.id}`);
    }
    return borrada;
  }

  async borrarLetra(id: string): Promise<boolean> {
    const borrada = await this.#cambiarLista(
      'No se pudo borrar la letra.',
      'Letra borrada',
      (almacen) => almacen.letras.borrar(id),
    );
    // Lo tecleado mientras se borraba no debe traerla de vuelta.
    if (borrada) this.#escrituras.descartar(`letra ${id}`);
    return borrada;
  }

  guardarEstimulo(id: string, datos: DatosDeEstimulo): Promise<boolean> {
    return this.#cambiarEstimulos('No se pudo guardar el estímulo.', (almacen) =>
      almacen.estimulos.guardar(id, datos),
    );
  }

  borrarEstimulo(id: string): Promise<boolean> {
    return this.#cambiarEstimulos('No se pudo eliminar el estímulo.', (almacen) =>
      almacen.estimulos.borrar(id),
    );
  }

  borrarPista(id: string): Promise<boolean> {
    return this.#intentar('No se pudo eliminar la pista.', async () => {
      await this.conTodoGuardado((almacen) => almacen.pistas.borrar(id));
      this.alCambiarArchivos();
    });
  }

  #cambiarEstimulos(
    fallo: string,
    cambiar: (almacen: Almacen) => Promise<void>,
  ): Promise<boolean> {
    return this.#intentar(fallo, async () => {
      const { almacen } = this;
      if (almacen === null) throw new Error('La copia local no está disponible.');
      await this.#escrituras.enExclusiva(() => cambiar(almacen));
      this.alGuardar();
    });
  }

  /** Aplica el cambio, relee las listas y, si se borró la letra abierta, muestra otra. */
  #cambiarLista(
    fallo: string,
    aviso: string,
    cambiar: (almacen: Almacen) => Promise<void>,
  ): Promise<boolean> {
    return this.#intentar(fallo, async () => {
      const { almacen, libretaAbierta } = this;
      if (almacen === null) throw new Error('La copia local no está disponible.');
      await this.#escrituras.enExclusiva(async () => {
        await cambiar(almacen);
        await this.#ponerListasAlDia(almacen, libretaAbierta?.id);
      });
      this.aviso = aviso;
      this.alGuardar();
    });
  }

  async #ponerListasAlDia(almacen: Almacen, libretaId?: string): Promise<void> {
    await this.#actualizarListas(almacen);
    if (this.idAbierta !== null && this.letraAbierta === undefined) {
      await this.#abrirAlguna(undefined, libretaId);
    }
  }

  /**
   * Corre una escritura de la sincronización y muestra lo que trajo. Devuelve si trajo algo.
   * El editor no espera: si el usuario escribe justo en ese momento, vale lo que escribió.
   */
  recibir(tarea: () => Promise<readonly Novedad[]>): Promise<boolean> {
    return this.#escrituras.enExclusiva(async () => {
      const novedades = await tarea();
      const { almacen, libretaAbierta } = this;
      if (almacen === null || novedades.length === 0) return false;
      for (const novedad of novedades) await this.#incorporar(novedad);
      await this.#ponerListasAlDia(almacen, libretaAbierta?.id);
      if (this.idAbierta === null && this.letras.length > 0) {
        const { letraAbierta } = await almacen.leerDispositivo();
        await this.#abrirAlguna(letraAbierta);
      }
      return true;
    });
  }

  /** Otra pestaña escribió en la base lo que llegó del servidor. */
  refrescar(): Promise<void> {
    return this.#escrituras.enExclusiva(async () => {
      const { almacen, libretaAbierta, idAbierta } = this;
      if (almacen === null) return;
      this.novedadesDeEntrenamiento += 1;
      this.novedadesDeArchivos += 1;
      if (!this.#escrituras.tienePendiente(`pista ${this.idDePistaAbierta}`)) {
        await this.oyenteDePista?.releer();
      }
      await this.#ponerListasAlDia(almacen, libretaAbierta?.id);
      if (idAbierta === null || idAbierta !== this.idAbierta) return;
      const letra = await almacen.letras.leer(idAbierta);
      const libreta = letra && (await almacen.libretas.leer(letra.datos.libretaId));
      if (letra === undefined || this.#escrituras.tienePendiente(`letra ${idAbierta}`)) return;
      this.#estudio.recibirLetra(letra.datos.texto, correccionesDe(letra.datos));
      if (libreta !== undefined && !this.#escrituras.tienePendiente(`libreta ${libreta.id}`)) {
        this.#recibirPronunciaciones(libreta.datos.pronunciaciones);
      }
    });
  }

  /** La cuenta no tenía nada: se empieza con la letra de ejemplo, como sin cuenta. */
  async estrenarSiHaceFalta(): Promise<void> {
    if (this.letras.length > 0 || this.libretas.length > 0) return;
    await this.#escrituras.enExclusiva(async () => {
      const { almacen } = this;
      if (almacen === null || !(await almacen.estaPorEstrenar())) return;
      await this.#estrenar(almacen);
      await this.#actualizarListas(almacen);
      await this.#abrirAlguna();
      this.alGuardar();
    });
  }

  async #incorporar(novedad: Novedad): Promise<void> {
    switch (novedad.recurso) {
      case 'letras':
        return this.#incorporarLetra(novedad);
      case 'libretas':
        return this.#incorporarLibreta(novedad);
      case 'ajustes':
        if (novedad.datos !== null) this.#incorporarAjustes(novedad.previos, novedad.datos);
        return;
      case 'estimulos':
      case 'sesiones':
        this.novedadesDeEntrenamiento += 1;
        return;
      case 'tomas':
        this.novedadesDeArchivos += 1;
        return;
      case 'pistas':
        return this.#incorporarPista(novedad);
    }
  }

  async #incorporarPista(novedad: Extract<Novedad, { recurso: 'pistas' }>): Promise<void> {
    const { id, datos, deshacer } = novedad;
    if (this.#escrituras.tienePendiente(`pista ${id}`)) {
      await deshacer();
      return;
    }
    this.novedadesDeArchivos += 1;
    this.oyenteDePista?.recibir(id, datos);
  }

  async #incorporarLetra(novedad: Extract<Novedad, { recurso: 'letras' }>): Promise<void> {
    const { id, datos, previos, copiaId } = novedad;
    const clave = `letra ${id}`;
    const estaAbierta = id === this.idAbierta;
    if (copiaId !== undefined) {
      if (estaAbierta) await this.#seguirEnLaCopia(clave, copiaId);
      const titulo = previos?.titulo ?? datos?.titulo ?? '';
      this.novedad = {
        texto: `«${titulo}» también cambió en otro dispositivo. Lo que escribiste aquí se conserva en una copia.`,
        ...(datos !== null && { verLetra: { id, etiqueta: 'Ver la otra versión' } }),
      };
      return;
    }
    if (novedad.conservada) {
      this.novedad = {
        texto: `«${datos?.titulo ?? ''}» se borró en otro dispositivo, pero se conservó porque tenía grabaciones que solo estaban en este.`,
        ...(!estaAbierta && { verLetra: { id, etiqueta: 'Abrirla' } }),
      };
      return;
    }
    if (this.#escrituras.tienePendiente(clave)) {
      await novedad.deshacer();
      return;
    }
    if (novedad.recuperado) {
      this.novedad = {
        texto: `Borraste «${datos?.titulo ?? ''}», pero cambió en otro dispositivo y se conservó.`,
        verLetra: { id, etiqueta: 'Abrirla' },
      };
      return;
    }
    if (!estaAbierta) return;
    if (datos !== null) {
      this.#estudio.recibirLetra(datos.texto, correccionesDe(datos));
      return;
    }
    this.novedad = { texto: `«${previos?.titulo ?? ''}» se borró en otro dispositivo.` };
  }

  /** El editor no se toca: lo que se ve ahora pertenece a la copia. */
  async #seguirEnLaCopia(clave: string, copiaId: string): Promise<void> {
    this.idAbierta = copiaId;
    if (this.#escrituras.tienePendiente(clave)) {
      this.#escrituras.descartar(clave);
      this.alEditar(this.#estudio.estado);
    }
    await this.almacen?.recordar({ letraAbierta: copiaId });
  }

  #incorporarLibreta({ id, datos, previos }: Extract<Novedad, { recurso: 'libretas' }>): void {
    if (datos === null || id !== this.libretaAbierta?.id) return;
    if (!this.#escrituras.tienePendiente(`libreta ${id}`)) {
      this.#recibirPronunciaciones(datos.pronunciaciones);
      return;
    }
    const pronunciaciones = datosDePronunciaciones(this.#estudio.pronunciaciones);
    const local: DatosDeLibreta = { ...(previos ?? datos), pronunciaciones };
    const fusion = fusionarLibretas({ base: previos ?? undefined, local, remoto: datos });
    this.#recibirPronunciaciones(fusion.pronunciaciones);
    this.alPronunciar(this.#estudio.pronunciaciones);
  }

  /** El motor reconoce un diccionario por identidad: sin cambios, conviene dejar el que hay. */
  #recibirPronunciaciones(nuevas: DatosDeLibreta['pronunciaciones']): void {
    const actuales = datosDePronunciaciones(this.#estudio.pronunciaciones);
    if (!sonIguales(actuales, nuevas)) this.#estudio.recibirPronunciaciones(nuevas);
  }

  #incorporarAjustes(previos: DatosDeAjuste | null, datos: DatosDeAjuste): void {
    const guardados = ajustesDeDatos(datos);
    if (!this.#escrituras.tienePendiente('ajustes')) {
      this.#ajustesGuardados = guardados;
      this.#estudio.ajustes = guardados;
      return;
    }
    const local = datosDeAjustes(this.#estudio.ajustes);
    // Distintos de los guardados: `anotarAjustes` los guardará.
    this.#estudio.ajustes = ajustesDeDatos(
      fusionarAjustes({ base: previos ?? local, local, remoto: datos }),
    );
  }

  async #intentar(fallo: string, tarea: () => Promise<void>): Promise<boolean> {
    this.error = '';
    try {
      await tarea();
      return true;
    } catch (error) {
      this.informar(fallo, error);
      return false;
    }
  }

  informar(fallo: string, error: unknown): void {
    this.error = `${fallo} ${motivoDe(error)}`;
    console.error(fallo, error);
  }
}
