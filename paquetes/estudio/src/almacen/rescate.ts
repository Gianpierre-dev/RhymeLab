import { aplicarEscritura, type Escritura } from './escrituras';
import type { Almacen } from './tipos';

/**
 * Al cerrar la pestaña no hay tiempo para IndexedDB, que es asíncrona. Lo pendiente se aparta
 * en `localStorage`, que escribe en el acto, y al volver a abrir se pasa a la base.
 */
export type Deposito = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** Con las cookies bloqueadas, hasta mirar `localStorage` falla. */
export function depositoDelNavegador(): Deposito | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

interface Rescate {
  /** Milisegundos desde 1970. */
  readonly apartadoEn: number;
  readonly escrituras: readonly Escritura[];
}

/** Cada cuenta aparta lo suyo por separado: otra persona no debe recibirlo. */
const prefijoDe = (cuentaId: string | null) =>
  cuentaId === null ? 'rhymelab.rescate.' : `rhymelab.rescate-de-${cuentaId}.`;
/**
 * Un guardado que ya estaba en curso pudo terminar justo después de apartar, con un texto
 * anterior. Solo se considera más nuevo lo guardado pasado este margen, en milisegundos.
 */
const MARGEN = 2_000;

/** Reemplaza lo que esta pestaña había apartado. Cada pestaña usa su propio nombre. */
export function apartarEscrituras(
  deposito: Deposito,
  pestana: string,
  escrituras: readonly Escritura[],
  ahora: number,
  cuentaId: string | null = null,
): void {
  const clave = prefijoDe(cuentaId) + pestana;
  try {
    if (escrituras.length === 0) {
      deposito.removeItem(clave);
      return;
    }
    const rescate: Rescate = { apartadoEn: ahora, escrituras };
    deposito.setItem(clave, JSON.stringify(rescate));
  } catch (error) {
    console.error('No se pudo apartar el último cambio.', error);
  }
}

function clavesDeRescate(deposito: Deposito, prefijo: string): string[] {
  return Array.from({ length: deposito.length }, (_, indice) => deposito.key(indice)).filter(
    (clave) => clave !== null && clave.startsWith(prefijo),
  ) as string[];
}

async function hayAlgoMasNuevo(
  almacen: Almacen,
  { recurso, id }: Escritura,
  apartadoEn: number,
): Promise<boolean> {
  const registro = await almacen[recurso].leer(id);
  return registro !== undefined && Date.parse(registro.actualizadoEn) > apartadoEn + MARGEN;
}

async function rescatar(almacen: Almacen, texto: string): Promise<void> {
  // La forma de los datos la comprueba el almacén al escribir.
  const { apartadoEn, escrituras } = JSON.parse(texto) as Rescate;
  for (const escritura of escrituras) {
    if (await hayAlgoMasNuevo(almacen, escritura, apartadoEn)) continue;
    await aplicarEscritura(almacen, escritura);
  }
}

/** Pasa a la base lo apartado. Lo que no se puede aplicar queda en el depósito. */
export async function rescatarEscrituras(
  deposito: Deposito,
  almacen: Almacen,
  cuentaId: string | null = null,
): Promise<void> {
  for (const clave of clavesDeRescate(deposito, prefijoDe(cuentaId))) {
    try {
      await rescatar(almacen, deposito.getItem(clave) ?? '');
      deposito.removeItem(clave);
    } catch (error) {
      console.error('No se pudo recuperar un cambio apartado.', error);
    }
  }
}
