import { abrirAlmacen } from '../../src/almacen/almacen-indexeddb';
import type { Almacen, Novedad, RecursoConArchivo } from '../../src/almacen/tipos';
import { Sincronizador } from '../../src/sincronizacion/sincronizador';
import type { ServidorFalso } from '../servidor-falso';

export interface Navegador {
  readonly nombre: string;
  readonly almacen: Almacen;
  readonly novedades: Novedad[];
  readonly danos: string[];
  readonly sincronizar: () => Promise<void>;
}

/** Un dispositivo con su base, conectado al servidor de prueba. */
export async function abrirNavegador(
  servidor: ServidorFalso,
  nombre: string = crypto.randomUUID(),
): Promise<Navegador> {
  const danos: string[] = [];
  const almacen = await abrirAlmacen({ nombre, alEncontrarDano: (_, id) => danos.push(id) });
  const novedades: Novedad[] = [];
  const sincronizador = new Sincronizador({
    almacen,
    transporte: servidor,
    escribir: async (tarea) => void novedades.push(...(await tarea())),
  });
  return { nombre, almacen, novedades, danos, sincronizar: () => sincronizador.ejecutar() };
}

/** Lo que hace la cola de subidas cuando termina con un archivo. */
export async function respaldar(
  servidor: ServidorFalso,
  { almacen }: Navegador,
  recurso: RecursoConArchivo,
  id: string,
): Promise<string> {
  const archivoId = servidor.confirmarArchivo();
  await almacen.respaldo.confirmarSubida(recurso, id, { archivoId, duracionSegundos: 12.5 });
  return archivoId;
}

export function terminar(transaccion: IDBTransaction): Promise<void> {
  return new Promise((cumplir, fallar) => {
    transaccion.oncomplete = () => cumplir();
    transaccion.onabort = () => fallar(transaccion.error ?? new Error('Se canceló.'));
  });
}

/** Abre la base tal como está, sin pasar por el almacén. */
export function abrirCruda(nombre: string): Promise<IDBDatabase> {
  return new Promise((cumplir, fallar) => {
    const peticion = indexedDB.open(nombre);
    peticion.onsuccess = () => cumplir(peticion.result);
    peticion.onerror = () => fallar(peticion.error ?? new Error('No se pudo abrir.'));
  });
}

export async function ponerCruda(nombre: string, tienda: string, fila: unknown): Promise<void> {
  const base = await abrirCruda(nombre);
  const transaccion = base.transaction([tienda], 'readwrite');
  transaccion.objectStore(tienda).put(fila);
  await terminar(transaccion);
  base.close();
}

export async function leerCrudas(nombre: string, tienda: string): Promise<unknown[]> {
  const base = await abrirCruda(nombre);
  const filas = await new Promise<unknown[]>((cumplir) => {
    const peticion = base.transaction([tienda]).objectStore(tienda).getAll();
    peticion.onsuccess = () => cumplir(peticion.result);
  });
  base.close();
  return filas;
}
