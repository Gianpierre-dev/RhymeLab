import { aplicarEscritura, type Escritura } from './escrituras';
import { fusionarLibretas, fusionarSesiones, sonIguales } from './fusion';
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
 * anterior. Dentro de este margen, en milisegundos, lo apartado es sin duda lo último.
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

/**
 * Puede ser posterior de verdad, o que el reloj haya retrocedido: la hora no alcanza para
 * descartar lo que se escribió.
 */
async function pareceMasNuevo(
  almacen: Almacen,
  { recurso, id }: Escritura,
  apartadoEn: number,
): Promise<boolean> {
  const registro = await almacen[recurso].leer(id);
  return registro !== undefined && Date.parse(registro.actualizadoEn) > apartadoEn + MARGEN;
}

/** Lo apartado vale, y lo que reemplaza queda en una copia. */
async function rescatarLetraEnDuda(
  almacen: Almacen,
  escritura: Extract<Escritura, { recurso: 'letras' }>,
): Promise<void> {
  const { id } = escritura;
  const guardada = await almacen.letras.leer(id);
  if (guardada !== undefined) {
    const copia = { ...guardada.datos, copiaDe: id };
    // Si aplicar falla, esto se reintenta en cada carga: la copia no se repite.
    const yaCopiada = (await almacen.letras.listar()).some(({ datos }) => sonIguales(datos, copia));
    if (!yaCopiada) await almacen.letras.guardar(crypto.randomUUID(), copia);
  }
  await aplicarEscritura(almacen, escritura);
}

function rescatarEnDuda(almacen: Almacen, escritura: Escritura): Promise<void> {
  switch (escritura.recurso) {
    case 'letras':
      return rescatarLetraEnDuda(almacen, escritura);
    case 'libretas': {
      const { id, pronunciaciones } = escritura;
      return almacen.libretas.modificar(id, (datos) =>
        fusionarLibretas({ base: undefined, local: { ...datos, pronunciaciones }, remoto: datos }),
      );
    }
    case 'sesiones':
      return almacen.sesiones.modificar(escritura.id, (datos) =>
        fusionarSesiones({ base: undefined, local: escritura.datos, remoto: datos }),
      );
    case 'ajustes':
    case 'pistas':
      return aplicarEscritura(almacen, escritura);
  }
}

async function yaEstaGuardada(almacen: Almacen, escritura: Escritura): Promise<boolean> {
  if (escritura.recurso !== 'letras') return false;
  const datos = (await almacen.letras.leer(escritura.id))?.datos;
  return datos !== undefined && sonIguales({ ...datos, ...escritura.contenido }, datos);
}

async function rescatar(
  almacen: Almacen,
  escritura: Escritura,
  apartadoEn: number,
): Promise<void> {
  if (await yaEstaGuardada(almacen, escritura)) return;
  const enDuda = await pareceMasNuevo(almacen, escritura, apartadoEn);
  await (enDuda ? rescatarEnDuda(almacen, escritura) : aplicarEscritura(almacen, escritura));
}

/** Devuelve las que no se pudieron aplicar. */
async function rescatarTodas(
  almacen: Almacen,
  { apartadoEn, escrituras }: Rescate,
): Promise<Escritura[]> {
  const pendientes: Escritura[] = [];
  for (const escritura of escrituras) {
    try {
      await rescatar(almacen, escritura, apartadoEn);
    } catch (error) {
      console.error('No se pudo recuperar un cambio apartado.', error);
      pendientes.push(escritura);
    }
  }
  return pendientes;
}

/** Pasa a la base lo apartado. Lo que no se puede aplicar queda en el depósito. */
export async function rescatarEscrituras(
  deposito: Deposito,
  almacen: Almacen,
  cuentaId: string | null = null,
): Promise<void> {
  for (const clave of clavesDeRescate(deposito, prefijoDe(cuentaId))) {
    try {
      // La forma de los datos la comprueba el almacén al escribir.
      const rescate = JSON.parse(deposito.getItem(clave) ?? '') as Rescate;
      const escrituras = await rescatarTodas(almacen, rescate);
      if (escrituras.length === 0) deposito.removeItem(clave);
      else deposito.setItem(clave, JSON.stringify({ ...rescate, escrituras }));
    } catch (error) {
      console.error('No se pudo recuperar un cambio apartado.', error);
    }
  }
}
