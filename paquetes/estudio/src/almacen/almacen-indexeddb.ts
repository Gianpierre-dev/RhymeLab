import { LIMITES, type Cambio } from '@rhymelab/contratos';
import { abrirBase, enTransaccion, esperar } from './base';
import { aLaNube } from './forma-en-la-nube';
import {
  borrarLetrasDe,
  borrarTomasDe,
  buscarCambio,
  confirmarCambio,
  escribir,
  leerFila,
  leerTodas,
  type Fila,
  type FilaDeCambio,
} from './filas';
import { RegistroAusente } from './motivo';
import { RespaldoEnLaBase } from './respaldo';
import { SincroniaLocal } from './sincronia';
import type {
  Almacen,
  Coleccion,
  ColaDeCambios,
  DatosEnLaNube,
  DatosPorRecurso,
  EstadoDelDispositivo,
  RecursoLocal,
  RegistroLocal,
  RespaldoLocal,
  Sincronia,
} from './tipos';
import { VALIDADORES } from './validacion';

const NOMBRE_DE_LA_BASE = 'rhymelab';
export const TODOS_LOS_RECURSOS = Object.keys(VALIDADORES) as RecursoLocal[];
const CLAVE_DEL_DISPOSITIVO = 'estado';
/** Lo que falta para saber si un traslado terminó. Lo escribe `cuenta/traslado.ts`. */
export const CLAVE_DEL_TRASLADO = 'traslado';

export interface OpcionesDelAlmacen {
  readonly nombre?: string;
  readonly alEncontrarDano?: (recurso: RecursoLocal, id: string, motivo: string) => void;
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
      leerTodas(transaccion, this.#recurso),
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
      if (previa === undefined || previa.eliminado) throw new RegistroAusente();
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

/**
 * Congela lo que hay ahora en el registro. `undefined` si está dañado, porque el servidor lo
 * rechazaría, o si su archivo todavía no está en la nube.
 */
function prepararEnvio({ idCambio, recurso, id }: FilaDeCambio, fila: Fila | undefined) {
  if (fila === undefined) return undefined;
  const identidad = { idCambio, id, versionConocida: fila.version };
  if (fila.eliminado) return { ...identidad, eliminado: true } as const;
  const resultado = VALIDADORES[recurso](fila.datos);
  if (!resultado.valido) return undefined;
  const datos = aLaNube(recurso, resultado.datos);
  return datos === null ? undefined : ({ ...identidad, eliminado: false, datos } as const);
}

class ColaLocal implements ColaDeCambios {
  readonly #base: IDBDatabase;

  constructor(base: IDBDatabase) {
    this.#base = base;
  }

  tomar<R extends RecursoLocal>(
    recurso: R,
    limite: number = LIMITES.cambiosPorEnvio,
  ): Promise<Cambio<DatosEnLaNube[R]>[]> {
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
        if (anotado.detenido !== undefined) continue;
        const envio =
          anotado.envio ??
          prepararEnvio(anotado, await leerFila(transaccion, recurso, anotado.id));
        if (envio === undefined) continue;
        if (anotado.envio === null) await esperar(cambios.put({ ...anotado, envio }));
        envios.push(envio);
      }
      return envios as Cambio<DatosEnLaNube[R]>[];
    });
  }

  async confirmar(idCambio: string, version: number): Promise<void> {
    const anotado = await enTransaccion(this.#base, ['cambios'], 'readonly', (transaccion) =>
      buscarCambio(transaccion, idCambio),
    );
    if (anotado === undefined) return;
    await enTransaccion(this.#base, [anotado.recurso, 'cambios'], 'readwrite', (transaccion) =>
      confirmarCambio(transaccion, anotado, version),
    );
  }
}

class AlmacenIndexedDb implements Almacen {
  readonly libretas;
  readonly letras;
  readonly ajustes;
  readonly pistas;
  readonly sesiones;
  readonly estimulos;
  readonly tomas;
  readonly cambios: ColaDeCambios;
  readonly sincronia: Sincronia;
  readonly respaldo: RespaldoLocal;
  readonly #base: IDBDatabase;

  constructor(base: IDBDatabase, alEncontrarDano: OpcionesDelAlmacen['alEncontrarDano']) {
    this.#base = base;
    this.libretas = new ColeccionLocal(base, 'libretas', alEncontrarDano);
    this.letras = new ColeccionLocal(base, 'letras', alEncontrarDano);
    this.ajustes = new ColeccionLocal(base, 'ajustes', alEncontrarDano);
    this.pistas = new ColeccionLocal(base, 'pistas', alEncontrarDano);
    this.sesiones = new ColeccionLocal(base, 'sesiones', alEncontrarDano);
    this.estimulos = new ColeccionLocal(base, 'estimulos', alEncontrarDano);
    this.tomas = new ColeccionLocal(base, 'tomas', alEncontrarDano);
    this.cambios = new ColaLocal(base);
    this.sincronia = new SincroniaLocal(base, alEncontrarDano);
    this.respaldo = new RespaldoEnLaBase(base);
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
      await ponerEstadoDelDispositivo(transaccion, juntos);
    });
  }

  operar<T>(
    modo: 'readonly' | 'readwrite',
    tarea: (transaccion: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    const almacenes = [...TODOS_LOS_RECURSOS, 'cambios', 'subidas', 'dispositivo'];
    return enTransaccion(this.#base, almacenes, modo, tarea);
  }

  async hayTrasladoSinTerminar(): Promise<boolean> {
    const marcas = await enTransaccion(this.#base, ['dispositivo'], 'readonly', (transaccion) =>
      esperar(transaccion.objectStore('dispositivo').count(CLAVE_DEL_TRASLADO)),
    );
    return marcas > 0;
  }

  cerrar(): void {
    this.#base.close();
  }
}

/** Los `undefined` no se guardan. */
export async function ponerEstadoDelDispositivo(
  transaccion: IDBTransaction,
  estado: EstadoDelDispositivo,
): Promise<void> {
  const definido = Object.fromEntries(
    Object.entries(estado).filter(([, valor]) => valor !== undefined),
  );
  await esperar(transaccion.objectStore('dispositivo').put(definido, CLAVE_DEL_DISPOSITIVO));
}

export async function leerEstadoDelDispositivo(
  transaccion: IDBTransaction,
): Promise<EstadoDelDispositivo> {
  const peticion = transaccion.objectStore('dispositivo').get(CLAVE_DEL_DISPOSITIVO) as IDBRequest<
    EstadoDelDispositivo | undefined
  >;
  return (await esperar(peticion)) ?? {};
}

/** Cada cuenta tiene su propia base: así los datos de dos personas nunca se mezclan. */
export function nombreDeLaBase(cuentaId: string | null): string {
  return cuentaId === null ? NOMBRE_DE_LA_BASE : `${NOMBRE_DE_LA_BASE}-${cuentaId}`;
}

export async function abrirAlmacen({
  nombre = NOMBRE_DE_LA_BASE,
  alEncontrarDano,
}: OpcionesDelAlmacen = {}): Promise<Almacen> {
  return new AlmacenIndexedDb(await abrirBase(nombre), alEncontrarDano);
}
