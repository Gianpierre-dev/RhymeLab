import { and, asc, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { Fila } from '../bd/acceso-de-usuario';
import { archivo } from '../bd/esquema';
import { registrarFallo } from '../http/registro-de-fallos';
import type { ContextoDeBiblioteca } from './archivos';

/** Cuánto se guarda el espacio de una subida. Deja terminar una empezada justo antes de vencer su URL. */
export const VIGENCIA_DE_RESERVA = 60 * 60_000;

const BORRADOS_POR_VEZ = 10;
const ESPERA_PARA_REINTENTAR = 10 * 60_000;

/**
 * Descarta las reservas vencidas y toma los archivos que toca borrar. Los aplaza al
 * tomarlos: así dos peticiones no borran lo mismo, y uno que falle se reintenta solo.
 */
function tomarPorBorrar({ acceso, reloj }: ContextoDeBiblioteca): Promise<Fila<typeof archivo>[]> {
  return acceso.transaccion(async (tx) => {
    await tx.bloquearEscrituras();
    const ahora = reloj();
    const vencidos = and(
      isNull(archivo.borrarDesde),
      isNotNull(archivo.venceEn),
      lte(archivo.venceEn, ahora),
    );
    if (vencidos !== undefined) await tx.actualizar(archivo, { borrarDesde: ahora }, vencidos);

    const filas = await tx.buscar(archivo, {
      donde: lte(archivo.borrarDesde, ahora),
      orden: asc(archivo.borrarDesde),
      limite: BORRADOS_POR_VEZ,
    });
    if (filas.length === 0) return filas;
    const ids = filas.map(({ id }) => id);
    const reintento = new Date(ahora.getTime() + ESPERA_PARA_REINTENTAR);
    await tx.actualizar(archivo, { borrarDesde: reintento }, inArray(archivo.id, ids));
    return filas;
  });
}

async function borrarObjeto(
  { acceso, almacenamiento, reloj }: ContextoDeBiblioteca,
  { id, clave, creadoEn }: Fila<typeof archivo>,
): Promise<void> {
  await almacenamiento.borrar(clave);
  const finDeReserva = new Date(creadoEn.getTime() + VIGENCIA_DE_RESERVA);
  if (reloj() >= finDeReserva) {
    await acceso.eliminar(archivo, eq(archivo.id, id));
    return;
  }
  // Su URL de subida todavía podría volver a crear el objeto: se borra otra vez al vencer.
  await acceso.actualizar(archivo, { borrarDesde: finDeReserva }, eq(archivo.id, id));
}

/**
 * Borra del almacenamiento lo que ya nadie usa. Se llama al pasar, desde peticiones del
 * propio usuario, así que nunca falla: lo que quede pendiente se reintenta en la siguiente.
 */
export async function limpiarArchivos(contexto: ContextoDeBiblioteca): Promise<void> {
  const operacion = 'borrar archivos sin uso';
  try {
    const filas = await tomarPorBorrar(contexto);
    const intentos = await Promise.allSettled(filas.map((fila) => borrarObjeto(contexto, fila)));
    for (const intento of intentos) {
      if (intento.status === 'rejected') registrarFallo(intento.reason, operacion);
    }
  } catch (error) {
    registrarFallo(error, operacion);
  }
}
