import { LIMITES, type Cambio } from '@rhymelab/contratos';
import { abrirBase, enTransaccion, esperar } from './base';
import type {
  Almacen,
  Coleccion,
  ColaDeCambios,
  DatosPorRecurso,
  EstadoDelDispositivo,
  RecursoLocal,
  RegistroLocal,
} from './tipos';
import { VALIDADORES } from './validacion';

const NOMBRE_DE_LA_BASE = 'rhymelab';
const CLAVE_DEL_DISPOSITIVO = 'estado';

/** Un registro tal como está en la base: sus datos pueden no ser lo que dicen. */
interface Fila {
  readonly id: string;
  readonly version: number;
  readonly pendiente: boolean;
  readonly eliminado: boolean;
  readonly actualizadoEn: string;
  readonly datos?: unknown;
}

interface FilaDeCambio {
  readonly orden: number;
  readonly idCambio: string;
  readonly recurso: RecursoLocal;
  readonly id: string;
  /** Lo que se entregó para enviar; `null` mientras nadie lo tomó. */
  readonly envio: Cambio<unknown> | null;
}

export interface OpcionesDelAlmacen {
  readonly nombre?: string;
  readonly alEncontrarDano?: (recurso: RecursoLocal, id: string, motivo: string) => void;
}

const leerFila = (transaccion: IDBTransaction, recurso: RecursoLocal, id: string) =>
  esperar(transaccion.objectStore(recurso).get(id) as IDBRequest<Fila | undefined>);

const cambiosDe = (transaccion: IDBTransaction, recurso: RecursoLocal, id: string) =>
  esperar(
    transaccion.objectStore('cambios').index('porRegistro').getAll([recurso, id]) as IDBRequest<
      FilaDeCambio[]
    >,
  );

/** Escribe el registro y su cambio. `datos` ausente lo deja eliminado. */
async function escribir(
  transaccion: IDBTransaction,
  recurso: RecursoLocal,
  id: string,
  previa: Fila | undefined,
  datos?: unknown,
): Promise<void> {
  const eliminado = datos === undefined;
  const fila: Fila = {
    id,
    version: previa?.version ?? 0,
    pendiente: true,
    eliminado,
    actualizadoEn: new Date().toISOString(),
    ...(!eliminado && { datos }),
  };
  await esperar(transaccion.objectStore(recurso).put(fila));

  const anotados = await cambiosDe(transaccion, recurso, id);
  if (anotados.some(({ envio }) => envio === null)) return;
  const cambio: Omit<FilaDeCambio, 'orden'> = {
    idCambio: crypto.randomUUID(),
    recurso,
    id,
    envio: null,
  };
  await esperar(transaccion.objectStore('cambios').add(cambio));
}

class ColeccionLocal<R extends RecursoLocal> implements Coleccion<DatosPorRecurso[R]> {
  readonly #base: IDBDatabase;
  readonly #recurso: R;
  readonly #alEncontrarDano: OpcionesDelAlmacen['alEncontrarDano'];

  constructor(base: IDBDatabase, recurso: R, alEncontrarDano: OpcionesDelAlmacen['alEncontrarDano']) {
    this.#base = base;
    this.#recurso = recurso;
    this.#alEncontrarDano = alEncontrarDano;
  }

  async listar(): Promise<RegistroLocal<DatosPorRecurso[R]>[]> {
    const filas = await enTransaccion(this.#base, [this.#recurso], 'readonly', (transaccion) =>
      esperar(transaccion.objectStore(this.#recurso).getAll() as IDBRequest<Fila[]>),
    );
    return filas.map((fila) => this.#comprobar(fila)).filter((registro) => registro !== undefined);
  }

  async leer(id: string): Promise<RegistroLocal<DatosPorRecurso[R]> | undefined> {
    const fila = await enTransaccion(this.#base, [this.#recurso], 'readonly', (transaccion) =>
      leerFila(transaccion, this.#recurso, id),
    );
    return fila && this.#comprobar(fila);
  }

  async guardar(id: string, datos: DatosPorRecurso[R]): Promise<void> {
    const validos = this.#exigirValidos(datos);
    await this.#escribiendo([], async (transaccion) => {
      const previa = await leerFila(transaccion, this.#recurso, id);
      await escribir(transaccion, this.#recurso, id, previa, validos);
    });
  }

  async modificar(
    id: string,
    cambiar: (datos: DatosPorRecurso[R]) => DatosPorRecurso[R],
  ): Promise<void> {
    await this.#escribiendo([], async (transaccion) => {
      const previa = await leerFila(transaccion, this.#recurso, id);
      if (previa === undefined || previa.eliminado) return;
      const registro = this.#comprobar(previa);
      if (registro === undefined) throw new Error('El registro guardado está dañado.');
      const datos = this.#exigirValidos(cambiar(registro.datos));
      await escribir(transaccion, this.#recurso, id, previa, datos);
    });
  }

  async borrar(id: string): Promise<void> {
    await this.#escribiendo(['letras', 'tomas'], async (transaccion) => {
      const previa = await leerFila(transaccion, this.#recurso, id);
      if (previa === undefined || previa.eliminado) return;
      await escribir(transaccion, this.#recurso, id, previa);
      if (this.#recurso === 'libretas') await borrarLetrasDe(transaccion, id);
      if (this.#recurso === 'letras') await borrarTomasDe(transaccion, id);
    });
  }

  #escribiendo(
    otros: readonly RecursoLocal[],
    tarea: (transaccion: IDBTransaction) => Promise<void>,
  ): Promise<void> {
    return enTransaccion(this.#base, [this.#recurso, 'cambios', ...otros], 'readwrite', tarea);
  }

  #exigirValidos(datos: unknown): DatosPorRecurso[R] {
    const resultado = VALIDADORES[this.#recurso](datos);
    if (!resultado.valido) throw new Error(resultado.motivo);
    return resultado.datos;
  }

  #comprobar(fila: Fila): RegistroLocal<DatosPorRecurso[R]> | undefined {
    if (fila.eliminado) return undefined;
    const resultado = VALIDADORES[this.#recurso](fila.datos);
    if (!resultado.valido) {
      this.#alEncontrarDano?.(this.#recurso, fila.id, resultado.motivo);
      return undefined;
    }
    const { id, version, pendiente, actualizadoEn } = fila;
    return { id, version, pendiente, actualizadoEn, datos: resultado.datos };
  }
}

async function borrarLetrasDe(transaccion: IDBTransaction, libretaId: string): Promise<void> {
  const letras = await esperar(
    transaccion.objectStore('letras').index('porLibreta').getAll(libretaId) as IDBRequest<Fila[]>,
  );
  for (const letra of letras) {
    await escribir(transaccion, 'letras', letra.id, letra);
    await borrarTomasDe(transaccion, letra.id);
  }
}

async function borrarTomasDe(transaccion: IDBTransaction, letraId: string): Promise<void> {
  const tomas = await esperar(
    transaccion.objectStore('tomas').index('porLetra').getAll(letraId) as IDBRequest<Fila[]>,
  );
  for (const toma of tomas) await escribir(transaccion, 'tomas', toma.id, toma);
}

/** Congela lo que hay ahora en el registro. `undefined` si está dañado: el servidor lo rechazaría. */
function prepararEnvio({ idCambio, recurso, id }: FilaDeCambio, fila: Fila | undefined) {
  if (fila === undefined) return undefined;
  const identidad = { idCambio, id, versionConocida: fila.version };
  if (fila.eliminado) return { ...identidad, eliminado: true } as const;
  const resultado = VALIDADORES[recurso](fila.datos);
  if (!resultado.valido) return undefined;
  return { ...identidad, eliminado: false, datos: resultado.datos } as const;
}

class ColaLocal implements ColaDeCambios {
  readonly #base: IDBDatabase;

  constructor(base: IDBDatabase) {
    this.#base = base;
  }

  tomar<R extends RecursoLocal>(
    recurso: R,
    limite: number = LIMITES.cambiosPorEnvio,
  ): Promise<Cambio<DatosPorRecurso[R]>[]> {
    return enTransaccion(this.#base, [recurso, 'cambios'], 'readwrite', async (transaccion) => {
      const cambios = transaccion.objectStore('cambios');
      const anotados = await esperar(
        cambios.index('porRecurso').getAll(recurso) as IDBRequest<FilaDeCambio[]>,
      );
      const envios: Cambio<unknown>[] = [];
      const vistos = new Set<string>();
      for (const anotado of anotados) {
        if (envios.length >= limite) break;
        // El segundo cambio de un registro espera la versión que deje el primero.
        if (vistos.has(anotado.id)) continue;
        vistos.add(anotado.id);
        const envio =
          anotado.envio ??
          prepararEnvio(anotado, await leerFila(transaccion, recurso, anotado.id));
        if (envio === undefined) continue;
        if (anotado.envio === null) await esperar(cambios.put({ ...anotado, envio }));
        envios.push(envio);
      }
      return envios as Cambio<DatosPorRecurso[R]>[];
    });
  }

  async confirmar(idCambio: string, version: number): Promise<void> {
    const anotado = await enTransaccion(this.#base, ['cambios'], 'readonly', (transaccion) =>
      esperar(
        transaccion.objectStore('cambios').index('porId').get(idCambio) as IDBRequest<
          FilaDeCambio | undefined
        >,
      ),
    );
    if (anotado === undefined) return;
    const { orden, recurso, id } = anotado;
    await enTransaccion(this.#base, [recurso, 'cambios'], 'readwrite', async (transaccion) => {
      await esperar(transaccion.objectStore('cambios').delete(orden));
      const fila = await leerFila(transaccion, recurso, id);
      if (fila === undefined) return;
      const pendiente = (await cambiosDe(transaccion, recurso, id)).length > 0;
      await esperar(transaccion.objectStore(recurso).put({ ...fila, version, pendiente }));
    });
  }
}

class AlmacenIndexedDb implements Almacen {
  readonly libretas;
  readonly letras;
  readonly ajustes;
  readonly pistas;
  readonly sesiones;
  readonly tomas;
  readonly cambios: ColaDeCambios;
  readonly #base: IDBDatabase;

  constructor(base: IDBDatabase, alEncontrarDano: OpcionesDelAlmacen['alEncontrarDano']) {
    this.#base = base;
    this.libretas = new ColeccionLocal(base, 'libretas', alEncontrarDano);
    this.letras = new ColeccionLocal(base, 'letras', alEncontrarDano);
    this.ajustes = new ColeccionLocal(base, 'ajustes', alEncontrarDano);
    this.pistas = new ColeccionLocal(base, 'pistas', alEncontrarDano);
    this.sesiones = new ColeccionLocal(base, 'sesiones', alEncontrarDano);
    this.tomas = new ColeccionLocal(base, 'tomas', alEncontrarDano);
    this.cambios = new ColaLocal(base);
  }

  async estaPorEstrenar(): Promise<boolean> {
    const cantidad = await enTransaccion(this.#base, ['libretas'], 'readonly', (transaccion) =>
      esperar(transaccion.objectStore('libretas').count()),
    );
    return cantidad === 0;
  }

  leerDispositivo(): Promise<EstadoDelDispositivo> {
    return enTransaccion(this.#base, ['dispositivo'], 'readonly', leerEstadoDelDispositivo);
  }

  recordar(cambios: Partial<EstadoDelDispositivo>): Promise<void> {
    return enTransaccion(this.#base, ['dispositivo'], 'readwrite', async (transaccion) => {
      const juntos = { ...(await leerEstadoDelDispositivo(transaccion)), ...cambios };
      const estado = Object.fromEntries(
        Object.entries(juntos).filter(([, valor]) => valor !== undefined),
      );
      await esperar(transaccion.objectStore('dispositivo').put(estado, CLAVE_DEL_DISPOSITIVO));
    });
  }

  cerrar(): void {
    this.#base.close();
  }
}

async function leerEstadoDelDispositivo(
  transaccion: IDBTransaction,
): Promise<EstadoDelDispositivo> {
  const peticion = transaccion.objectStore('dispositivo').get(CLAVE_DEL_DISPOSITIVO) as IDBRequest<
    EstadoDelDispositivo | undefined
  >;
  return (await esperar(peticion)) ?? {};
}

export async function abrirAlmacen({
  nombre = NOMBRE_DE_LA_BASE,
  alEncontrarDano,
}: OpcionesDelAlmacen = {}): Promise<Almacen> {
  return new AlmacenIndexedDb(await abrirBase(nombre), alEncontrarDano);
}
