import type { EditorState } from '@codemirror/state';
import { ID_DE_AJUSTES } from '@rhymelab/contratos';
import type { PalabraPronunciada } from '@rhymelab/motor';
import { abrirAlmacen } from './almacen/almacen-indexeddb';
import { aplicarEscritura, type Escritura } from './almacen/escrituras';
import { GuardadoConEspera, type EstadoDeGuardado } from './almacen/guardado';
import { motivoDe } from './almacen/motivo';
import { apartarEscrituras, rescatarEscrituras, type Deposito } from './almacen/rescate';
import type { Almacen } from './almacen/tipos';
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
}

const ESPERA = 600;
const ESPERA_MAXIMA = 4_000;

/** Con las cookies bloqueadas, hasta mirar `localStorage` falla. */
function depositoDelNavegador(): Deposito | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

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

  readonly letraAbierta = $derived(this.letras.find(({ id }) => id === this.idAbierta));
  readonly libretaAbierta = $derived(
    this.libretas.find(({ id }) => id === this.letraAbierta?.libretaId),
  );

  /** Se cumple cuando ya se recuperó todo, o se supo que no se puede. */
  readonly iniciada: Promise<void>;
  almacen: Almacen | null = null;

  readonly #estudio: Estudio;
  readonly #deposito = depositoDelNavegador();
  readonly #pestana = crypto.randomUUID();
  readonly #escrituras = new GuardadoConEspera<Escritura>({
    espera: ESPERA,
    esperaMaxima: ESPERA_MAXIMA,
    escribir: async (escritura) => {
      if (this.almacen !== null) await aplicarEscritura(this.almacen, escritura);
    },
    alCambiar: (estado) => (this.guardado = estado),
  });
  #ajustesGuardados: Ajustes;
  #vistaGuardada: Vista;
  /** Para que, al abrir dos letras seguidas, gane la última. */
  #ultimaApertura = 0;

  constructor(estudio: Estudio) {
    this.#estudio = estudio;
    this.#ajustesGuardados = estudio.ajustes;
    this.#vistaGuardada = estudio.vista;
    this.iniciada = this.#iniciar();
  }

  async #iniciar(): Promise<void> {
    try {
      const almacen = await abrirAlmacen({
        alEncontrarDano: (recurso, id, motivo) =>
          console.warn(`Se omitió un registro dañado de ${recurso} (${id}): ${motivo}`),
      });
      this.almacen = almacen;
      if (this.#deposito !== null) await rescatarEscrituras(this.#deposito, almacen);
      if (await almacen.estaPorEstrenar()) await this.#estrenar(almacen);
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

  async #estrenar(almacen: Almacen): Promise<void> {
    const libretaId = crypto.randomUUID();
    await almacen.libretas.guardar(libretaId, { nombre: 'Mi libreta', pronunciaciones: [] });
    await almacen.letras.guardar(crypto.randomUUID(), {
      libretaId,
      titulo: 'Letra de ejemplo',
      copiaDe: null,
      ...contenidoDeLetra(LETRA_DE_EJEMPLO, SIN_CORRECCIONES),
    });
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
      .map(({ id, datos: { libretaId, titulo } }) => ({ id, libretaId, titulo }))
      .toSorted((una, otra) => enOrden(una.titulo, otra.titulo));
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

  /** Deja una escritura en espera, protegida si se cierra la pestaña. */
  anotar(clave: string, crear: () => Escritura): void {
    if (this.almacen !== null) this.#escrituras.anotar(clave, crear);
  }

  /** La pestaña puede cerrarse sin otro aviso: lo pendiente queda a salvo en el acto. */
  asegurar(): void {
    const deposito = this.#deposito;
    if (deposito === null) return;
    const apartar = () =>
      apartarEscrituras(deposito, this.#pestana, this.#escrituras.pendientes, Date.now());
    apartar();
    if (this.#escrituras.pendientes.length > 0) void this.#escrituras.vaciar().then(apartar);
  }

  reintentar(): void {
    void this.#escrituras.vaciar();
  }

  /** Devuelve si la letra quedó abierta. */
  async abrir(id: string): Promise<boolean> {
    if (id === this.idAbierta) return true;
    return this.#intentar('No se pudo abrir la letra.', async () => {
      await this.#escrituras.vaciar();
      if (this.guardado.fase === 'error') {
        throw new Error('Hay cambios sin guardar en la letra actual.');
      }
      if (!(await this.#mostrar(id))) throw new Error('No se puede leer esa letra.');
      this.aviso = `Letra abierta: ${this.letraAbierta?.titulo ?? ''}`;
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
      almacen.letras.modificar(id, (datos) => ({ ...datos, titulo })),
    );
  }

  borrarLibreta(id: string): Promise<boolean> {
    return this.#cambiarLista('No se pudo borrar la libreta.', 'Libreta borrada', (almacen) =>
      almacen.libretas.borrar(id),
    );
  }

  borrarLetra(id: string): Promise<boolean> {
    return this.#cambiarLista('No se pudo borrar la letra.', 'Letra borrada', (almacen) =>
      almacen.letras.borrar(id),
    );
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
      await cambiar(almacen);
      await this.#actualizarListas(almacen);
      const seBorroLaAbierta = this.idAbierta !== null && this.letraAbierta === undefined;
      if (seBorroLaAbierta) await this.#abrirAlguna(undefined, libretaAbierta?.id);
      this.aviso = aviso;
    });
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
