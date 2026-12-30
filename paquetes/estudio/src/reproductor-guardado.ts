import type { Almacen, DatosDePista, RegistroLocal, RejillaDePista } from './almacen/tipos';
import type { CopiaLocal, OyenteDePistaRemota } from './copia-local.svelte';
import { reproductor, type OyenteDePista } from './reproductor.svelte';

export type PistaDeBiblioteca = RegistroLocal<DatosDePista>;

/** Guarda la pista cargada, con su archivo, y cada cambio de su rejilla. */
export class PistaGuardada implements OyenteDePista, OyenteDePistaRemota {
  readonly #copia: CopiaLocal;
  readonly #almacen: Almacen;

  constructor(copia: CopiaLocal, almacen: Almacen) {
    this.#copia = copia;
    this.#almacen = almacen;
  }

  async recuperar(): Promise<DatosDePista | undefined> {
    const { pistaAbierta } = await this.#almacen.leerDispositivo();
    if (pistaAbierta === undefined) return undefined;
    const pista = await this.#almacen.pistas.leer(pistaAbierta);
    // Sin su archivo todavía no se puede abrir.
    if (pista === undefined || pista.datos.archivo === null) return undefined;
    this.#copia.idDePistaAbierta = pistaAbierta;
    return pista.datos;
  }

  alCargar(archivo: File, rejilla: RejillaDePista, duracionSegundos: number): void {
    const id = crypto.randomUUID();
    const datos = {
      ...rejilla,
      nombre: archivo.name,
      archivo: archivo.slice(0, archivo.size, archivo.type),
      duracionSegundos,
    };
    this.#reemplazar(id, () => this.#almacen.pistas.guardar(id, datos));
  }

  alAjustar(rejilla: RejillaDePista): void {
    const id = this.#copia.idDePistaAbierta;
    if (id === null) return;
    this.#copia.anotar(`pista ${id}`, () => ({ recurso: 'pistas', id, rejilla }));
  }

  alQuitar(): void {
    this.#reemplazar(null, () => Promise.resolve());
  }

  /**
   * Con cuenta, la anterior sigue en la biblioteca. Sin cuenta se borra: no hay desde dónde
   * volver a elegirla.
   */
  #reemplazar(id: string | null, guardar: () => Promise<void>): void {
    const anterior = this.#copia.idDePistaAbierta;
    this.#copia.idDePistaAbierta = id;
    const reemplazar = async () => {
      await guardar();
      await this.#almacen.recordar({ pistaAbierta: id ?? undefined });
      if (anterior !== null && !this.#copia.conCuenta) await this.#almacen.pistas.borrar(anterior);
      this.#copia.alCambiarArchivos();
    };
    reemplazar().catch((error: unknown) =>
      this.#copia.informar('La pista suena, pero no se pudo guardar.', error),
    );
  }

  async listar(): Promise<PistaDeBiblioteca[]> {
    const pistas = await this.#almacen.pistas.listar();
    return pistas.toSorted((una, otra) =>
      una.datos.nombre.localeCompare(otra.datos.nombre, 'es', { numeric: true }),
    );
  }

  /** Pone en el reproductor una pista de la biblioteca. */
  async abrir(id: string): Promise<void> {
    if (reproductor.cargandoPista || id === this.#copia.idDePistaAbierta) return;
    try {
      // La rejilla recién tocada puede estar por escribirse.
      await this.#copia.guardarTodo();
      const pista = await this.#almacen.pistas.leer(id);
      if (pista === undefined) throw new Error('Ya no está en tu biblioteca.');
      if (!(await reproductor.restaurarPista(pista.datos))) return;
      this.#copia.idDePistaAbierta = id;
      await this.#almacen.recordar({ pistaAbierta: id });
    } catch (error) {
      this.#copia.informar('No se pudo abrir la pista.', error);
    }
  }

  /** Devuelve si se pudo. */
  async borrar(id: string): Promise<boolean> {
    if (!(await this.#copia.borrarPista(id))) return false;
    if (id === this.#copia.idDePistaAbierta) reproductor.quitarPista();
    return true;
  }

  recibir(id: string, datos: DatosDePista | null): void {
    if (id !== this.#copia.idDePistaAbierta) return;
    if (datos !== null) {
      reproductor.recibirRejilla(datos);
      return;
    }
    const nombre = reproductor.pista?.nombre ?? '';
    reproductor.quitarPista();
    this.#copia.novedad = { texto: `«${nombre}» se eliminó en otro dispositivo.` };
  }

  /** Si la pista todavía se está guardando, la lectura espera a que termine esa escritura. */
  async releer(): Promise<void> {
    const id = this.#copia.idDePistaAbierta;
    if (id !== null) this.recibir(id, (await this.#almacen.pistas.leer(id))?.datos ?? null);
  }
}

async function enlazar(copia: CopiaLocal): Promise<PistaGuardada | null> {
  await copia.iniciada;
  if (copia.almacen === null) return null;
  const guardada = new PistaGuardada(copia, copia.almacen);
  const pista = await guardada.recuperar();
  // No se espera: el panel ya puede mostrar que la pista se está preparando.
  if (pista !== undefined) void reproductor.restaurarPista(pista);
  reproductor.oyente = guardada;
  copia.oyenteDePista = guardada;
  return guardada;
}

let enlace: Promise<PistaGuardada | null> | null = null;

/** Recupera la última pista, solo la primera vez que hace falta el reproductor. */
export function enlazarReproductor(copia: CopiaLocal): Promise<PistaGuardada | null> {
  enlace ??= enlazar(copia).catch((error: unknown) => {
    copia.informar('No se pudo recuperar la pista.', error);
    return null;
  });
  return enlace;
}
