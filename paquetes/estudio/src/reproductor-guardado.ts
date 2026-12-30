import type { Almacen, DatosDePista, RejillaDePista } from './almacen/tipos';
import type { CopiaLocal } from './copia-local.svelte';
import { reproductor, type OyenteDePista } from './reproductor.svelte';

/** Guarda la pista cargada, con su archivo, y cada cambio de su rejilla. */
class PistaGuardada implements OyenteDePista {
  readonly #copia: CopiaLocal;
  readonly #almacen: Almacen;
  #id: string | undefined;

  constructor(copia: CopiaLocal, almacen: Almacen) {
    this.#copia = copia;
    this.#almacen = almacen;
  }

  async recuperar(): Promise<DatosDePista | undefined> {
    const { pistaAbierta } = await this.#almacen.leerDispositivo();
    if (pistaAbierta === undefined) return undefined;
    this.#id = pistaAbierta;
    return (await this.#almacen.pistas.leer(pistaAbierta))?.datos;
  }

  alCargar(archivo: File, rejilla: RejillaDePista): void {
    const id = crypto.randomUUID();
    const datos = {
      ...rejilla,
      nombre: archivo.name,
      archivo: archivo.slice(0, archivo.size, archivo.type),
    };
    this.#reemplazar(id, () => this.#almacen.pistas.guardar(id, datos));
  }

  alAjustar(rejilla: RejillaDePista): void {
    const id = this.#id;
    if (id === undefined) return;
    this.#copia.anotar(`pista ${id}`, () => ({ recurso: 'pistas', id, rejilla }));
  }

  alQuitar(): void {
    this.#reemplazar(undefined, () => Promise.resolve());
  }

  /** La pista anterior se borra: ya no hay desde dónde volver a elegirla. */
  #reemplazar(id: string | undefined, guardar: () => Promise<void>): void {
    const anterior = this.#id;
    this.#id = id;
    const reemplazar = async () => {
      await guardar();
      await this.#almacen.recordar({ pistaAbierta: id });
      if (anterior !== undefined) await this.#almacen.pistas.borrar(anterior);
    };
    reemplazar().catch((error: unknown) =>
      this.#copia.informar('La pista suena, pero no se pudo guardar.', error),
    );
  }
}

async function enlazar(copia: CopiaLocal): Promise<void> {
  await copia.iniciada;
  if (copia.almacen === null) return;
  const guardada = new PistaGuardada(copia, copia.almacen);
  const pista = await guardada.recuperar();
  // No se espera: el panel ya puede mostrar que la pista se está preparando.
  if (pista !== undefined) void reproductor.restaurarPista(pista);
  reproductor.oyente = guardada;
}

let enlace: Promise<void> | null = null;

/** Recupera la última pista, solo la primera vez que hace falta el reproductor. */
export function enlazarReproductor(copia: CopiaLocal): Promise<void> {
  enlace ??= enlazar(copia).catch((error: unknown) =>
    copia.informar('No se pudo recuperar la pista.', error),
  );
  return enlace;
}
