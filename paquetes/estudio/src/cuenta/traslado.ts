import {
  CLAVE_DEL_TRASLADO,
  leerEstadoDelDispositivo,
  ponerEstadoDelDispositivo,
  TODOS_LOS_RECURSOS,
} from '../almacen/almacen-indexeddb';
import { esperar } from '../almacen/base';
import { anotarCambio, cambiosDe, leerFila, leerTodas, ponerFila, type Fila } from '../almacen/filas';
import { sonIguales } from '../almacen/fusion';
import { FallaLocal } from '../almacen/motivo';
import type { Almacen, EstadoDelDispositivo, RecursoLocal } from '../almacen/tipos';
import { letraDeEstreno, LIBRETA_DE_ESTRENO } from './estreno';

/*
 * Pasa las filas tal como están guardadas, sin validarlas: una que esta versión no puede leer
 * también es del usuario. Son dos bases, así que no cabe en una sola transacción:
 * 1. En el destino se copia todo o nada, junto con una marca que dice qué se copió.
 * 2. En el origen se comprueba que nada cambió y se vacía, anotando que ese traslado terminó.
 * 3. Se quita la marca del destino.
 * Si se corta antes del paso 2, al abrir el destino la marca permite retirar lo copiado. Si se
 * corta después, el origen dice que terminó, y lo copiado se queda.
 */

export interface OpcionesDeTraslado {
  /** Llevar también la letra de ejemplo que nadie tocó. */
  readonly conEstreno: boolean;
}

interface FilaDeRecurso {
  readonly recurso: RecursoLocal;
  readonly fila: Fila;
}

interface Copiada {
  readonly recurso: RecursoLocal;
  readonly id: string;
  readonly actualizadoEn: string;
  /** Lo que el destino tenía con ese identificador. */
  readonly previa?: Fila;
}

interface Marca {
  readonly id: string;
  readonly copiadas: readonly Copiada[];
  readonly estadoPrevio: EstadoDelDispositivo;
}

interface Contenido {
  readonly filas: readonly FilaDeRecurso[];
  readonly estado: EstadoDelDispositivo;
}

/** En el origen: los traslados que ya terminaron. */
const CLAVE_DE_LOS_TERMINADOS = 'trasladados';
/** Si otra pestaña no deja de escribir en el origen, no se insiste para siempre. */
const INTENTOS = 3;

const dispositivoDe = (transaccion: IDBTransaction) => transaccion.objectStore('dispositivo');

async function leerContenido(transaccion: IDBTransaction): Promise<Contenido> {
  const filas: FilaDeRecurso[] = [];
  for (const recurso of TODOS_LOS_RECURSOS) {
    for (const fila of await leerTodas(transaccion, recurso)) {
      if (!fila.eliminado) filas.push({ recurso, fila });
    }
  }
  return { filas, estado: await leerEstadoDelDispositivo(transaccion) };
}

const filasDe = (filas: readonly FilaDeRecurso[], recurso: RecursoLocal) =>
  filas.filter((una) => una.recurso === recurso).map(({ fila }) => fila);

/** El identificador que guarda un campo, aunque el resto de los datos esté dañado. */
function referenciaDe({ datos }: Fila, campo: 'letraId' | 'libretaId'): string | undefined {
  if (typeof datos !== 'object' || datos === null) return undefined;
  const valor: unknown = Reflect.get(datos, campo);
  return typeof valor === 'string' ? valor : undefined;
}

/** Lo que creó la app y nadie tocó: se puede dejar, porque lo vuelve a crear igual. */
function elegirEstreno(filas: readonly FilaDeRecurso[]): Set<Fila> {
  const conTomas = new Set(filasDe(filas, 'tomas').map((toma) => referenciaDe(toma, 'letraId')));
  const letras = filasDe(filas, 'letras');
  const deEstreno = new Set(
    letras.filter((letra) => {
      const libretaId = referenciaDe(letra, 'libretaId');
      if (libretaId === undefined || conTomas.has(letra.id)) return false;
      return sonIguales(letra.datos, letraDeEstreno(libretaId));
    }),
  );
  const enUso = new Set(
    letras.filter((letra) => !deEstreno.has(letra)).map((letra) => referenciaDe(letra, 'libretaId')),
  );
  const vacias = filasDe(filas, 'libretas').filter(
    ({ id, datos }) => !enUso.has(id) && sonIguales(datos, LIBRETA_DE_ESTRENO),
  );
  return new Set([...deEstreno, ...vacias]);
}

/** Una letra de la cuenta que se va a reemplazar por otra versión queda en una copia. */
async function copiarSiDifiere(
  transaccion: IDBTransaction,
  previa: Fila,
  { datos }: Fila,
): Promise<Fila | null> {
  if (sonIguales(previa.datos, datos)) return null;
  const { id: copiaDe, actualizadoEn } = previa;
  const copia: Fila = {
    id: crypto.randomUUID(),
    version: 0,
    pendiente: true,
    eliminado: false,
    actualizadoEn,
    datos: { ...(previa.datos as object), copiaDe },
  };
  await ponerFila(transaccion, 'letras', copia);
  await anotarCambio(transaccion, 'letras', copia.id);
  return copia;
}

/** Todo o nada. Devuelve los ajustes que no se copiaron porque el destino tiene los suyos. */
async function copiar(
  transaccion: IDBTransaction,
  id: string,
  { filas, estado }: Contenido,
): Promise<ReadonlySet<Fila>> {
  const copiadas: Copiada[] = [];
  const omitidas = new Set<Fila>();
  for (const { recurso, fila } of filas) {
    const previa = await leerFila(transaccion, recurso, fila.id);
    if (recurso === 'ajustes' && previa !== undefined && !previa.eliminado) {
      omitidas.add(fila);
      continue;
    }
    if (recurso === 'letras' && previa !== undefined && !previa.eliminado) {
      const copia = await copiarSiDifiere(transaccion, previa, fila);
      if (copia !== null) copiadas.push({ recurso, id: copia.id, actualizadoEn: copia.actualizadoEn });
    }
    await ponerFila(transaccion, recurso, {
      ...fila,
      version: previa?.version ?? 0,
      pendiente: true,
      ...(previa?.conocido !== undefined && { conocido: previa.conocido }),
    });
    await anotarCambio(transaccion, recurso, fila.id);
    const { actualizadoEn } = fila;
    copiadas.push({ recurso, id: fila.id, actualizadoEn, ...(previa && { previa }) });
  }
  const estadoPrevio = await leerEstadoDelDispositivo(transaccion);
  await ponerEstadoDelDispositivo(transaccion, { ...estado, ...estadoPrevio });
  const marca: Marca = { id, copiadas, estadoPrevio };
  await esperar(dispositivoDe(transaccion).put(marca, CLAVE_DEL_TRASLADO));
  return omitidas;
}

const huellaDe = (filas: readonly FilaDeRecurso[]) =>
  filas.map(({ recurso, fila }) => `${recurso} ${fila.id} ${fila.actualizadoEn}`).join('\n');

const leerTerminados = async (transaccion: IDBTransaction): Promise<readonly string[]> => {
  const leidos = dispositivoDe(transaccion).get(CLAVE_DE_LOS_TERMINADOS) as IDBRequest<
    readonly string[] | undefined
  >;
  return (await esperar(leidos)) ?? [];
};

/** Vacía el origen, salvo lo que se queda. Si algo cambió desde que se leyó, no toca nada. */
async function entregar(
  transaccion: IDBTransaction,
  id: string,
  leidas: readonly FilaDeRecurso[],
  seQuedan: ReadonlySet<Fila>,
): Promise<boolean> {
  const { filas, estado } = await leerContenido(transaccion);
  if (huellaDe(filas) !== huellaDe(leidas)) return false;
  const terminados = await leerTerminados(transaccion);
  for (const nombre of [...TODOS_LOS_RECURSOS, 'cambios', 'subidas', 'dispositivo']) {
    await esperar(transaccion.objectStore(nombre).clear());
  }
  for (const { recurso, fila } of leidas) {
    if (!seQuedan.has(fila)) continue;
    await ponerFila(transaccion, recurso, fila);
    await anotarCambio(transaccion, recurso, fila.id);
  }
  const { vista, grabacion } = estado;
  await ponerEstadoDelDispositivo(transaccion, { vista, grabacion });
  await esperar(dispositivoDe(transaccion).put([...terminados, id], CLAVE_DE_LOS_TERMINADOS));
  return true;
}

const quitarMarca = (transaccion: IDBTransaction) =>
  esperar(dispositivoDe(transaccion).delete(CLAVE_DEL_TRASLADO));

const leerMarca = (transaccion: IDBTransaction) =>
  esperar(dispositivoDe(transaccion).get(CLAVE_DEL_TRASLADO) as IDBRequest<Marca | undefined>);

async function retirarUna(
  transaccion: IDBTransaction,
  { recurso, id, actualizadoEn, previa }: Copiada,
): Promise<void> {
  const actual = await leerFila(transaccion, recurso, id);
  // Si se cambió después, ya es de esta cuenta.
  if (actual?.actualizadoEn !== actualizadoEn) return;
  if (previa === undefined) await esperar(transaccion.objectStore(recurso).delete(id));
  else await ponerFila(transaccion, recurso, previa);
  if (previa?.pendiente === true) return;
  for (const { orden } of await cambiosDe(transaccion, recurso, id)) {
    await esperar(transaccion.objectStore('cambios').delete(orden));
  }
}

/** Deja el destino como estaba antes de copiar. */
async function retirar(transaccion: IDBTransaction): Promise<void> {
  const marca = await leerMarca(transaccion);
  if (marca === undefined) return;
  for (const copiada of marca.copiadas) await retirarUna(transaccion, copiada);
  await ponerEstadoDelDispositivo(transaccion, marca.estadoPrevio);
  await quitarMarca(transaccion);
}

/**
 * Resuelve un traslado anterior que se cortó: lo copiado se queda si el origen llegó a vaciarse,
 * y si no, se retira. Debe correr antes de que el destino se sincronice.
 */
export async function terminarTraslado(origen: Almacen, destino: Almacen): Promise<void> {
  const marca = await destino.operar('readonly', leerMarca);
  if (marca === undefined) return;
  const terminados = await origen.operar('readonly', leerTerminados);
  await destino.operar('readwrite', async (transaccion) => {
    if (terminados.includes(marca.id)) await quitarMarca(transaccion);
    else await retirar(transaccion);
  });
}

/** Devuelve si terminó; `false`, sin cambiar nada, si el origen cambió mientras se copiaba. */
async function intentarTraslado(
  origen: Almacen,
  destino: Almacen,
  { conEstreno }: OpcionesDeTraslado,
): Promise<boolean> {
  const { filas, estado } = await origen.operar('readonly', leerContenido);
  const estreno = conEstreno ? new Set<Fila>() : elegirEstreno(filas);
  const seLlevan = filas.filter(({ fila }) => !estreno.has(fila));
  const id = crypto.randomUUID();
  const omitidas = await destino.operar('readwrite', (transaccion) =>
    copiar(transaccion, id, { filas: seLlevan, estado }),
  );
  let entregado = false;
  try {
    entregado = await origen.operar('readwrite', (transaccion) =>
      entregar(transaccion, id, filas, omitidas),
    );
  } finally {
    if (!entregado) await destino.operar('readwrite', retirar);
  }
  return entregado;
}

/**
 * Pasa a la base de una cuenta lo que se hizo sin ella, con los mismos identificadores, y vacía el
 * origen. Si falla, las dos bases quedan como estaban.
 */
export async function trasladar(
  origen: Almacen,
  destino: Almacen,
  opciones: OpcionesDeTraslado,
): Promise<void> {
  await terminarTraslado(origen, destino);
  for (let intento = 0; intento < INTENTOS; intento += 1) {
    if (!(await intentarTraslado(origen, destino, opciones))) continue;
    try {
      await destino.operar('readwrite', quitarMarca);
    } catch (error) {
      // Lo resolverá la próxima apertura: el origen ya dice que terminó.
      console.warn('No se pudo cerrar el traslado.', error);
    }
    return;
  }
  throw new FallaLocal('Se está escribiendo en otra pestaña. Ciérrala y vuelve a intentarlo.');
}
