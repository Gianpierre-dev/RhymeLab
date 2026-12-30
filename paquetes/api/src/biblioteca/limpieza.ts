import { and, asc, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { VIGENCIA_DE_URL } from '../almacenamiento/almacenamiento';
import type { Fila } from '../bd/acceso-de-usuario';
import { archivo } from '../bd/esquema';
import { registrarFallo } from '../http/registro-de-fallos';
import type { ContextoDeBiblioteca } from './archivos';

const MINUTO = 60_000;

/** Cuánto se guarda una reserva sin confirmar: deja terminar una subida empezada a último momento. */
export const VIGENCIA_DE_RESERVA = 60 * MINUTO;

/**
 * Desde que se reserva hasta que su URL de subida ya no sirve. El minuto extra cubre la
 * diferencia entre el reloj de la API y el del almacenamiento.
 */
export const PLAZO_DE_LA_URL = VIGENCIA_DE_URL + MINUTO;

const BORRADOS_POR_VEZ = 10;
const ESPERA_PARA_REINTENTAR = 10 * MINUTO;
const ESPERA_BREVE = 250;

/**
 * Descarta los vencidos y toma los archivos que toca borrar. Los aplaza al tomarlos: así
 * dos peticiones no borran lo mismo, y uno que falle se reintenta solo.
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

/**
 * Borra el objeto y, según la edad de su reserva, decide qué queda por hacer:
 * - Con la URL de subida vigente, el objeto puede volver a crearse: el archivo sigue
 *   ocupando su espacio y se borra otra vez cuando la URL venza.
 * - Con la URL vencida, deja de ocupar espacio. Todavía se borra una última vez, por si
 *   terminó tarde una subida empezada a tiempo.
 * - Pasado también ese plazo, no queda nada que recordar.
 */
async function borrarObjeto(
  { acceso, almacenamiento, reloj }: ContextoDeBiblioteca,
  { id, clave, creadoEn }: Fila<typeof archivo>,
): Promise<void> {
  // La hora es la de antes de borrar: la URL pudo usarse mientras se borraba.
  const edad = reloj().getTime() - creadoEn.getTime();
  await almacenamiento.borrar(clave);

  const suyo = eq(archivo.id, id);
  if (edad >= VIGENCIA_DE_RESERVA) {
    await acceso.eliminar(archivo, suyo);
    return;
  }
  const alCumplir = (plazo: number) => new Date(creadoEn.getTime() + plazo);
  const cambios =
    edad >= PLAZO_DE_LA_URL
      ? { tamanoBytes: 0, borrarDesde: alCumplir(VIGENCIA_DE_RESERVA) }
      : { borrarDesde: alCumplir(PLAZO_DE_LA_URL) };
  await acceso.actualizar(archivo, cambios, suyo);
}

async function limpiar(contexto: ContextoDeBiblioteca): Promise<void> {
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

/**
 * Borra del almacenamiento lo que ya nadie usa, hasta diez archivos por vez. Se llama al
 * pasar, desde peticiones del propio usuario; nunca falla ni las retrasa más que
 * `esperaMaxima`, en milisegundos.
 *
 * Si el almacenamiento tarda más, la limpieza sigue sola después de responder. Es seguro:
 * usa sus propias transacciones, no las de quien la llama, y registra sus errores. Si el
 * proceso termina antes, lo tomado ya quedó anotado para reintentarse.
 *
 * Los objetos de una cuenta borrada no se limpian: sus filas de `archivo`, donde están las
 * claves, se borran con ella. Hoy ninguna ruta borra cuentas; la que lo haga debe borrar
 * antes todo lo que haya bajo el prefijo `<id del usuario>/`.
 */
export async function limpiarArchivos(
  contexto: ContextoDeBiblioteca,
  esperaMaxima = ESPERA_BREVE,
): Promise<void> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const espera = new Promise<void>((resolver) => {
    temporizador = setTimeout(resolver, esperaMaxima);
  });
  await Promise.race([limpiar(contexto), espera]);
  clearTimeout(temporizador);
}
