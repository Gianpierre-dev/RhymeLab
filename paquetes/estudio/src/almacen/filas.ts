import type { Cambio } from '@rhymelab/contratos';
import { esperar } from './base';
import type { MotivoDeEspera, RecursoLocal } from './tipos';

/* Las filas de la base y las operaciones sobre ellas dentro de una transacción ya abierta. */

/** Un registro tal como está en la base: sus datos pueden no ser lo que dicen. */
export interface Fila {
  readonly id: string;
  readonly version: number;
  readonly pendiente: boolean;
  readonly eliminado: boolean;
  readonly actualizadoEn: string;
  readonly datos?: unknown;
  /**
   * Lo último que tuvo el servidor, para saber qué cambió cada lado al fusionar. Tiene la forma
   * de la nube.
   */
  readonly conocido?: unknown;
}

export interface FilaDeCambio {
  readonly orden: number;
  readonly idCambio: string;
  readonly recurso: RecursoLocal;
  readonly id: string;
  /** Lo que se entregó para enviar; `null` mientras nadie lo tomó. */
  readonly envio: Cambio<unknown> | null;
  /** Por qué el servidor no lo admite. Mientras esté, el cambio no se vuelve a entregar. */
  readonly detenido?: MotivoDeEspera;
}

/**
 * Las letras no lo guardan: sus conflictos se resuelven con una copia, no fusionando. Las sesiones
 * tampoco: entre dos vale la que duró más.
 */
const RECURSOS_QUE_SE_FUSIONAN: ReadonlySet<RecursoLocal> = new Set([
  'libretas',
  'ajustes',
  'estimulos',
  'pistas',
  'tomas',
]);

export const loConocido = (recurso: RecursoLocal, datos: unknown): Pick<Fila, 'conocido'> =>
  RECURSOS_QUE_SE_FUSIONAN.has(recurso) ? { conocido: datos } : {};

export const leerFila = (transaccion: IDBTransaction, recurso: RecursoLocal, id: string) =>
  esperar(transaccion.objectStore(recurso).get(id) as IDBRequest<Fila | undefined>);

export const leerTodas = (transaccion: IDBTransaction, recurso: RecursoLocal) =>
  esperar(transaccion.objectStore(recurso).getAll() as IDBRequest<Fila[]>);

export async function ponerFila(
  transaccion: IDBTransaction,
  recurso: RecursoLocal,
  fila: Fila,
): Promise<void> {
  await esperar(transaccion.objectStore(recurso).put(fila));
}

export const cambiosDe = (transaccion: IDBTransaction, recurso: RecursoLocal, id: string) =>
  esperar(
    transaccion.objectStore('cambios').index('porRegistro').getAll([recurso, id]) as IDBRequest<
      FilaDeCambio[]
    >,
  );

export const buscarCambio = (transaccion: IDBTransaction, idCambio: string) =>
  esperar(
    transaccion.objectStore('cambios').index('porId').get(idCambio) as IDBRequest<
      FilaDeCambio | undefined
    >,
  );

/** Deja un cambio sin tomar para el registro. Si ya había uno, lo que se escribió se junta en él. */
export async function anotarCambio(
  transaccion: IDBTransaction,
  recurso: RecursoLocal,
  id: string,
  detenido?: MotivoDeEspera,
): Promise<void> {
  const cambios = transaccion.objectStore('cambios');
  const anotados = await cambiosDe(transaccion, recurso, id);
  const sinTomar = anotados.find(({ envio }) => envio === null);
  if (sinTomar !== undefined) {
    if (sinTomar.detenido === undefined) return;
    // El registro cambió: puede que ahora sí lo admitan.
    const { orden, idCambio } = sinTomar;
    await esperar(cambios.put({ orden, idCambio, recurso, id, envio: null }));
    return;
  }
  const cambio: Omit<FilaDeCambio, 'orden'> = {
    idCambio: crypto.randomUUID(),
    recurso,
    id,
    envio: null,
    ...(detenido !== undefined && { detenido }),
  };
  await esperar(cambios.add(cambio));
}

/** Escribe el registro y su cambio. `datos` ausente lo deja eliminado. */
export async function escribir(
  transaccion: IDBTransaction,
  recurso: RecursoLocal,
  id: string,
  previa: Fila | undefined,
  datos?: unknown,
): Promise<void> {
  const eliminado = datos === undefined;
  await ponerFila(transaccion, recurso, {
    id,
    version: previa?.version ?? 0,
    pendiente: true,
    eliminado,
    actualizadoEn: new Date().toISOString(),
    ...(previa?.conocido !== undefined && { conocido: previa.conocido }),
    ...(!eliminado && { datos }),
  });
  await anotarCambio(transaccion, recurso, id);
}

/** El servidor guardó ese cambio: lo quita de la cola y fija la versión del registro. */
export async function confirmarCambio(
  transaccion: IDBTransaction,
  { orden, recurso, id, envio }: FilaDeCambio,
  version: number,
): Promise<void> {
  await esperar(transaccion.objectStore('cambios').delete(orden));
  const fila = await leerFila(transaccion, recurso, id);
  if (fila === undefined) return;
  const pendiente = (await cambiosDe(transaccion, recurso, id)).length > 0;
  const conocido =
    envio !== null && !envio.eliminado ? loConocido(recurso, envio.datos) : undefined;
  await ponerFila(transaccion, recurso, { ...fila, version, pendiente, ...conocido });
}

export const tomasDe = (transaccion: IDBTransaction, letraId: string) =>
  esperar(
    transaccion.objectStore('tomas').index('porLetra').getAll(letraId) as IDBRequest<Fila[]>,
  );

export const letrasDe = (transaccion: IDBTransaction, libretaId: string) =>
  esperar(
    transaccion.objectStore('letras').index('porLibreta').getAll(libretaId) as IDBRequest<Fila[]>,
  );

export async function borrarTomasDe(transaccion: IDBTransaction, letraId: string): Promise<void> {
  for (const toma of await tomasDe(transaccion, letraId)) {
    await escribir(transaccion, 'tomas', toma.id, toma);
  }
}

export async function borrarLetrasDe(
  transaccion: IDBTransaction,
  libretaId: string,
): Promise<void> {
  for (const letra of await letrasDe(transaccion, libretaId)) {
    await escribir(transaccion, 'letras', letra.id, letra);
    await borrarTomasDe(transaccion, letra.id);
  }
}
