export type Migracion = (base: IDBDatabase, transaccion: IDBTransaction) => void;

/** La posición más uno es la versión del esquema. Una migración publicada no se edita. */
export const MIGRACIONES: readonly Migracion[] = [
  (base) => {
    base.createObjectStore('libretas', { keyPath: 'id' });
    // Las letras eliminadas no tienen datos, así que no entran en el índice.
    base.createObjectStore('letras', { keyPath: 'id' }).createIndex('porLibreta', 'datos.libretaId');
    base.createObjectStore('ajustes', { keyPath: 'id' });
    base.createObjectStore('pistas', { keyPath: 'id' });
    base.createObjectStore('sesiones', { keyPath: 'id' });
    const cambios = base.createObjectStore('cambios', { keyPath: 'orden', autoIncrement: true });
    cambios.createIndex('porId', 'idCambio', { unique: true });
    cambios.createIndex('porRecurso', 'recurso');
    cambios.createIndex('porRegistro', ['recurso', 'id']);
    base.createObjectStore('dispositivo');
  },
  (base) => {
    base.createObjectStore('tomas', { keyPath: 'id' }).createIndex('porLetra', 'datos.letraId');
  },
  (base) => {
    base.createObjectStore('estimulos', { keyPath: 'id' });
  },
  (base) => {
    // Lo que falta para respaldar cada pista y cada toma. Las que ya había se respaldan solas.
    base.createObjectStore('subidas', { keyPath: ['recurso', 'id'] });
  },
];

const falloDe = (error: DOMException | null, mensaje: string) => error ?? new Error(mensaje);

export function abrirBase(
  nombre: string,
  migraciones: readonly Migracion[] = MIGRACIONES,
): Promise<IDBDatabase> {
  return new Promise((cumplir, fallar) => {
    const peticion = indexedDB.open(nombre, migraciones.length);
    peticion.onupgradeneeded = ({ oldVersion }) => {
      const { result: base, transaction: transaccion } = peticion;
      if (transaccion === null) return;
      for (const migrar of migraciones.slice(oldVersion)) migrar(base, transaccion);
    };
    peticion.onerror = () => fallar(falloDe(peticion.error, 'No se pudo abrir la base local.'));
    // Sin `onblocked`: si otra pestaña tarda en cerrar su conexión, solo se espera.
    peticion.onsuccess = () => {
      const base = peticion.result;
      // Sin esto, una pestaña vieja impediría para siempre abrir la app actualizada en otra.
      base.onversionchange = () => base.close();
      cumplir(base);
    };
  });
}

export function esperar<T>(peticion: IDBRequest<T>): Promise<T> {
  return new Promise((cumplir, fallar) => {
    peticion.onsuccess = () => cumplir(peticion.result);
    peticion.onerror = () => fallar(falloDe(peticion.error, 'Falló una lectura o escritura local.'));
  });
}

function finDe(transaccion: IDBTransaction): Promise<void> {
  return new Promise((cumplir, fallar) => {
    transaccion.oncomplete = () => cumplir();
    transaccion.onabort = () =>
      fallar(falloDe(transaccion.error, 'Se canceló una escritura local.'));
  });
}

/** Todo o nada: si la tarea falla, no queda escrito nada de lo que hizo. */
export async function enTransaccion<T>(
  base: IDBDatabase,
  almacenes: readonly string[],
  modo: 'readonly' | 'readwrite',
  tarea: (transaccion: IDBTransaction) => Promise<T>,
): Promise<T> {
  const transaccion = base.transaction([...almacenes], modo);
  const fin = finDe(transaccion);
  try {
    const resultado = await tarea(transaccion);
    await fin;
    return resultado;
  } catch (error) {
    try {
      transaccion.abort();
    } catch {
      // Ya se había cancelado sola.
    }
    await fin.catch(() => undefined);
    throw error;
  }
}
