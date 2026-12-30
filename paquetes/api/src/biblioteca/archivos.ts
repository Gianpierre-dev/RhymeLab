import {
  CUOTAS,
  type ClaseDeArchivo,
  type MotivoDeRechazo,
  type NuevaSubida,
  type RespuestaDeConfirmacion,
  type RespuestaDeDescarga,
  type RespuestaDeSubida,
} from '@rhymelab/contratos';
import { and, eq, gt, isNotNull, isNull, or } from 'drizzle-orm';
import type { Almacenamiento } from '../almacenamiento/almacenamiento';
import type { AccesoDeUsuario, Fila } from '../bd/acceso-de-usuario';
import { archivo } from '../bd/esquema';
import { ErrorDeApi } from '../http/errores';
import { registrarFallo } from '../http/registro-de-fallos';
import { limpiarArchivos, PLAZO_DE_LA_URL, VIGENCIA_DE_RESERVA } from './limpieza';
import { disposicionDeDescarga, sanearNombre } from './nombre-de-archivo';

/** Cuánto espera un archivo confirmado a que se guarde la pista o la toma que lo usa. */
const VIGENCIA_SIN_USAR = 24 * 60 * 60_000;
/** Al pedir una subida se espera más a la limpieza: puede liberar el espacio que hace falta. */
const ESPERA_PARA_LIBERAR = 2_000;

export interface ContextoDeBiblioteca {
  readonly acceso: AccesoDeUsuario;
  readonly almacenamiento: Almacenamiento;
  readonly reloj: () => Date;
}

const sumar = (fecha: Date, milisegundos: number) => new Date(fecha.getTime() + milisegundos);

/** Los que se pueden confirmar, descargar o usar: en uso, o todavía sin vencer. */
function estaVigente(ahora: Date) {
  const { borrarDesde, venceEn } = archivo;
  return and(isNull(borrarDesde), or(isNull(venceEn), gt(venceEn, ahora)));
}

/**
 * Los que cuentan para el tope de subidas: sin confirmar, o ya descartados pero con una
 * URL que todavía serviría para volver a subirlos. Los de tamaño 0 ya se borraron.
 */
function estaEnCurso(ahora: Date) {
  const { borrarDesde, confirmadoEn, creadoEn, tamanoBytes } = archivo;
  const urlVigente = gt(creadoEn, sumar(ahora, -PLAZO_DE_LA_URL));
  const reutilizable = and(isNotNull(borrarDesde), urlVigente);
  return and(gt(tamanoBytes, 0), or(isNull(confirmadoEn), reutilizable));
}

async function exigirArchivoVigente(
  acceso: AccesoDeUsuario,
  id: string,
  ahora: Date,
): Promise<Fila<typeof archivo>> {
  const [fila] = await acceso.buscar(archivo, {
    donde: and(eq(archivo.id, id), estaVigente(ahora)),
  });
  if (fila === undefined) throw new ErrorDeApi('no_encontrado');
  return fila;
}

/** Guarda el espacio del archivo antes de que se suba, y devuelve la URL para subirlo. */
export async function pedirSubida(
  contexto: ContextoDeBiblioteca,
  usuarioId: string,
  { clase, nombre, tipo, bytes }: NuevaSubida,
): Promise<RespuestaDeSubida> {
  const { acceso, almacenamiento, reloj } = contexto;
  await limpiarArchivos(contexto, ESPERA_PARA_LIBERAR);

  const id = crypto.randomUUID();
  const clave = `${usuarioId}/${id}`;
  const { url, venceEn } = await almacenamiento.firmarSubida({ clave, tipo, bytes });
  const confirmarAntesDe = await acceso.transaccion(async (tx) => {
    // Sin esto, dos subidas simultáneas pasarían juntas el límite de espacio.
    await tx.bloquearEscrituras();
    const ahora = reloj();
    if ((await tx.contar(archivo, estaEnCurso(ahora))) >= CUOTAS.subidasEnCurso) {
      throw new ErrorDeApi('demasiadas_subidas');
    }
    // Todos cuentan, también los descartados: solo la limpieza libera su espacio.
    const ocupados = await tx.sumar(archivo, archivo.tamanoBytes);
    if (ocupados + bytes > CUOTAS.bytesPorUsuario) throw new ErrorDeApi('espacio_insuficiente');

    const vencimiento = sumar(ahora, VIGENCIA_DE_RESERVA);
    const reserva = { id, clave, clase, nombre: sanearNombre(nombre, tipo), tipoMime: tipo };
    await tx.insertar(archivo, [
      { ...reserva, tamanoBytes: bytes, creadoEn: ahora, venceEn: vencimiento },
    ]);
    return vencimiento;
  });

  return {
    archivoId: id,
    url,
    cabeceras: { 'content-type': tipo },
    venceEn: venceEn.toISOString(),
    confirmarAntesDe: confirmarAntesDe.toISOString(),
  };
}

function presentarConfirmado({ id, venceEn }: Fila<typeof archivo>): RespuestaDeConfirmacion {
  return { archivoId: id, usarAntesDe: venceEn?.toISOString() ?? null };
}

/** Si el objeto está completo. Que el almacenamiento falle no dice nada del archivo. */
async function llegoCompleto(
  almacenamiento: Almacenamiento,
  { clave, tamanoBytes }: Fila<typeof archivo>,
): Promise<boolean> {
  try {
    return (await almacenamiento.consultar(clave))?.bytes === tamanoBytes;
  } catch (error) {
    registrarFallo(error, 'confirmar una subida');
    throw new ErrorDeApi('almacenamiento_no_disponible');
  }
}

/** Comprueba en el almacenamiento que el archivo llegó entero. Si no, lo descarta. */
export async function confirmarSubida(
  contexto: ContextoDeBiblioteca,
  id: string,
): Promise<RespuestaDeConfirmacion> {
  const { acceso, almacenamiento, reloj } = contexto;
  const reserva = await exigirArchivoVigente(acceso, id, reloj());
  if (reserva.confirmadoEn !== null) return presentarConfirmado(reserva);

  // La consulta va fuera de la transacción: la red no debe retener el bloqueo del usuario.
  const completo = await llegoCompleto(almacenamiento, reserva);
  const confirmado = await acceso.transaccion(async (tx) => {
    await tx.bloquearEscrituras();
    const ahora = reloj();
    const actual = await exigirArchivoVigente(tx, id, ahora);
    // Otra confirmación simultánea pudo llegar antes.
    if (actual.confirmadoEn !== null) return actual;
    if (!completo) {
      await soltarArchivo(tx, id, ahora);
      return null;
    }
    const cambios = { confirmadoEn: ahora, venceEn: sumar(ahora, VIGENCIA_SIN_USAR) };
    await tx.actualizar(archivo, cambios, eq(archivo.id, id));
    return { ...actual, ...cambios };
  });
  if (confirmado !== null) return presentarConfirmado(confirmado);

  await limpiarArchivos(contexto);
  throw new ErrorDeApi('subida_incompleta');
}

export async function pedirDescarga(
  { acceso, almacenamiento, reloj }: ContextoDeBiblioteca,
  id: string,
): Promise<RespuestaDeDescarga> {
  const fila = await exigirArchivoVigente(acceso, id, reloj());
  if (fila.confirmadoEn === null) throw new ErrorDeApi('no_encontrado');

  const { clave, nombre, tipoMime, tamanoBytes } = fila;
  const disposicion = disposicionDeDescarga(nombre);
  const { url, venceEn } = await almacenamiento.firmarDescarga({ clave, disposicion });
  return { url, venceEn: venceEn.toISOString(), nombre, tipo: tipoMime, bytes: tamanoBytes };
}

/** Deja un archivo por borrar. Su espacio se libera al limpiarlo. */
export async function soltarArchivo(
  acceso: AccesoDeUsuario,
  id: string,
  ahora: Date,
): Promise<void> {
  await acceso.actualizar(archivo, { borrarDesde: ahora }, eq(archivo.id, id));
}

interface CambioDeArchivo {
  readonly clase: ClaseDeArchivo;
  /** El que usa ahora el registro; nulo si es nuevo o está eliminado. */
  readonly previo: string | null;
  readonly nuevo: string;
  readonly ahora: Date;
}

/** Un registro solo puede usar un archivo confirmado, de su clase y que nadie más use. */
export async function revisarArchivo(
  acceso: AccesoDeUsuario,
  { clase, previo, nuevo, ahora }: CambioDeArchivo,
): Promise<MotivoDeRechazo | null> {
  if (previo === nuevo) return null;
  // Solo vencen los que nadie usa.
  const sinUsar = and(isNotNull(archivo.confirmadoEn), gt(archivo.venceEn, ahora));
  const disponible = and(eq(archivo.id, nuevo), eq(archivo.clase, clase), sinUsar);
  const cantidad = await acceso.contar(archivo, and(disponible, isNull(archivo.borrarDesde)));
  return cantidad === 0 ? 'archivo_inexistente' : null;
}

/** Pone en uso un archivo ya revisado y suelta el que reemplaza. */
export async function usarArchivo(
  acceso: AccesoDeUsuario,
  { previo, nuevo, ahora }: Omit<CambioDeArchivo, 'clase'>,
): Promise<void> {
  if (previo === nuevo) return;
  await acceso.actualizar(archivo, { venceEn: null }, eq(archivo.id, nuevo));
  if (previo !== null) await soltarArchivo(acceso, previo, ahora);
}

/** El archivo de un registro vigente, que siempre lo tiene. */
export function exigirArchivoId({ id, archivoId }: { id: string; archivoId: string | null }) {
  if (archivoId === null) throw new Error(`El registro ${id} no tiene archivo`);
  return archivoId;
}
