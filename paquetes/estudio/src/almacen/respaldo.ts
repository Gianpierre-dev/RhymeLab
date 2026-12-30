import { enTransaccion, esperar } from './base';
import { cambiosDe, escribir, leerFila, leerTodas, ponerFila, type Fila } from './filas';
import {
  RECURSOS_CON_ARCHIVO,
  type ArchivoGuardado,
  type DatosDePista,
  type DatosDeToma,
  type RecursoConArchivo,
  type RespaldoLocal,
} from './tipos';
import { VALIDADORES } from './validacion';

/** Lo que se sabe de la subida de un archivo que todavía no está en la nube. */
interface FilaDeSubida {
  readonly recurso: RecursoConArchivo;
  readonly id: string;
  /** El archivo que el servidor espera; falta si todavía no se pidió subirlo. */
  readonly archivoId?: string;
  readonly rechazos?: number;
}

type ParteDeArchivo = Pick<ArchivoGuardado, 'nombre' | 'archivo' | 'archivoId' | 'duracionSegundos'>;

const leerSubida = (transaccion: IDBTransaction, recurso: RecursoConArchivo, id: string) =>
  esperar(
    transaccion.objectStore('subidas').get([recurso, id]) as IDBRequest<FilaDeSubida | undefined>,
  );

const ponerSubida = (transaccion: IDBTransaction, subida: FilaDeSubida) =>
  esperar(transaccion.objectStore('subidas').put(subida));

export const quitarSubida = (transaccion: IDBTransaction, recurso: RecursoConArchivo, id: string) =>
  esperar(transaccion.objectStore('subidas').delete([recurso, id]));

/** El servidor no reconoció el archivo que decía tener. */
export async function contarRechazo(
  transaccion: IDBTransaction,
  recurso: RecursoConArchivo,
  id: string,
): Promise<void> {
  const { rechazos = 0 } = (await leerSubida(transaccion, recurso, id)) ?? {};
  await ponerSubida(transaccion, { recurso, id, rechazos: rechazos + 1 });
}

function archivoDePista({ nombre, archivo, archivoId, duracionSegundos }: DatosDePista): ParteDeArchivo {
  return {
    nombre,
    archivo,
    archivoId: archivoId ?? null,
    duracionSegundos: duracionSegundos ?? null,
  };
}

function archivoDeToma({ audio, archivoId, duracionSegundos, grabadaEn }: DatosDeToma): ParteDeArchivo {
  // Los dos puntos no se admiten en un nombre de archivo.
  const nombre = `Toma ${grabadaEn.replace(/[:.]/g, '-')}.wav`;
  return { nombre, archivo: audio, archivoId: archivoId ?? null, duracionSegundos };
}

/** `undefined` si está dañado: ya lo avisa quien lo lee para mostrarlo. */
function archivoDe(recurso: RecursoConArchivo, datos: unknown): ParteDeArchivo | undefined {
  if (recurso === 'pistas') {
    const leida = VALIDADORES.pistas(datos);
    return leida.valido ? archivoDePista(leida.datos) : undefined;
  }
  const leida = VALIDADORES.tomas(datos);
  return leida.valido ? archivoDeToma(leida.datos) : undefined;
}

export class RespaldoEnLaBase implements RespaldoLocal {
  readonly #base: IDBDatabase;

  constructor(base: IDBDatabase) {
    this.#base = base;
  }

  async listar(): Promise<ArchivoGuardado[]> {
    const encontrados = await this.#con([...RECURSOS_CON_ARCHIVO, 'cambios', 'subidas'], 'readonly', async (transaccion) => {
      const archivos: { readonly fila: Fila; readonly archivo: ArchivoGuardado }[] = [];
      for (const recurso of RECURSOS_CON_ARCHIVO) {
        for (const fila of await leerTodas(transaccion, recurso)) {
          const parte = fila.eliminado ? undefined : archivoDe(recurso, fila.datos);
          if (parte === undefined) continue;
          const { id, version } = fila;
          const subida = await leerSubida(transaccion, recurso, id);
          const cambios = await cambiosDe(transaccion, recurso, id);
          const archivo = {
            ...parte,
            recurso,
            id,
            registrado: version > 0 && parte.archivoId !== null,
            detenido: cambios.find(({ detenido }) => detenido !== undefined)?.detenido ?? null,
            subidaEmpezada: subida?.archivoId ?? null,
            rechazos: subida?.rechazos ?? 0,
          };
          archivos.push({ fila, archivo });
        }
      }
      return archivos;
    });
    return encontrados
      .toSorted((uno, otro) => uno.fila.actualizadoEn.localeCompare(otro.fila.actualizadoEn))
      .map(({ archivo }) => archivo);
  }

  async empezarSubida(recurso: RecursoConArchivo, id: string, archivoId: string): Promise<void> {
    await this.#con(['subidas'], 'readwrite', async (transaccion) => {
      const previa = await leerSubida(transaccion, recurso, id);
      await ponerSubida(transaccion, { ...previa, recurso, id, archivoId });
    });
  }

  async olvidarSubida(recurso: RecursoConArchivo, id: string): Promise<void> {
    await this.#con(['subidas'], 'readwrite', async (transaccion) => {
      const { rechazos } = (await leerSubida(transaccion, recurso, id)) ?? {};
      if (rechazos === undefined) await quitarSubida(transaccion, recurso, id);
      else await ponerSubida(transaccion, { recurso, id, rechazos });
    });
  }

  async confirmarSubida(
    recurso: RecursoConArchivo,
    id: string,
    { archivoId, duracionSegundos }: { archivoId: string; duracionSegundos: number },
  ): Promise<void> {
    await this.#con([recurso, 'cambios', 'subidas'], 'readwrite', async (transaccion) => {
      const { rechazos } = (await leerSubida(transaccion, recurso, id)) ?? {};
      // Los rechazos se olvidan cuando el servidor acepta el registro, no antes.
      if (rechazos === undefined) await quitarSubida(transaccion, recurso, id);
      else await ponerSubida(transaccion, { recurso, id, rechazos });
      const fila = await leerFila(transaccion, recurso, id);
      if (fila === undefined || fila.eliminado) return;
      const datos = { ...(fila.datos as object), archivoId, duracionSegundos };
      await escribir(transaccion, recurso, id, fila, datos);
    });
  }

  guardarDescarga(
    recurso: RecursoConArchivo,
    id: string,
    { archivoId, archivo }: { archivoId: string; archivo: Blob },
  ): Promise<boolean> {
    return this.#con([recurso], 'readwrite', async (transaccion) => {
      const fila = await leerFila(transaccion, recurso, id);
      if (fila === undefined || fila.eliminado) return false;
      const datos = fila.datos as DatosDePista | DatosDeToma;
      if (datos.archivoId !== archivoId) return false;
      const campo = recurso === 'pistas' ? { archivo } : { audio: archivo };
      // El servidor ya lo tiene: no queda pendiente.
      await ponerFila(transaccion, recurso, { ...fila, datos: { ...datos, ...campo } });
      return true;
    });
  }

  async limpiar(): Promise<void> {
    await this.#con([...RECURSOS_CON_ARCHIVO, 'subidas'], 'readwrite', async (transaccion) => {
      const subidas = await esperar(
        transaccion.objectStore('subidas').getAll() as IDBRequest<FilaDeSubida[]>,
      );
      for (const { recurso, id, archivoId } of subidas) {
        const fila = await leerFila(transaccion, recurso, id);
        const sigue = fila !== undefined && !fila.eliminado && archivoId !== undefined;
        if (sigue) await ponerSubida(transaccion, { recurso, id, archivoId });
        else await quitarSubida(transaccion, recurso, id);
      }
    });
  }

  #con<T>(
    almacenes: readonly string[],
    modo: 'readonly' | 'readwrite',
    tarea: (transaccion: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    return enTransaccion(this.#base, almacenes, modo, tarea);
  }
}
