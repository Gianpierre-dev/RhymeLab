import { TIPOS_DE_ARCHIVO, type RespuestaDeDescarga } from '@rhymelab/contratos';
import type { ArchivoGuardado, RecursoConArchivo, RespaldoLocal } from '../almacen/tipos';
import { ErrorDeApi } from '../red/cliente';
import { ArchivoImposible } from './fallas';
import type { Descarga, RedDeArchivos } from './red-de-archivos';

export const porBajar = (archivos: readonly ArchivoGuardado[]): ArchivoGuardado[] =>
  archivos.filter(({ archivo, archivoId }) => archivo === null && archivoId !== null);

const ADMITIDOS: Readonly<Record<RecursoConArchivo, readonly string[]>> = {
  pistas: TIPOS_DE_ARCHIVO.pista,
  tomas: TIPOS_DE_ARCHIVO.toma,
};

const sinParametros = (tipo: string) => tipo.split(';', 1)[0]?.trim().toLowerCase() ?? '';

/**
 * Lo descargado tiene que ser lo que se pidió: un intermediario puede cambiarlo. No se repite
 * solo, para no bajar una y otra vez el mismo archivo.
 */
function comprobar(
  recurso: RecursoConArchivo,
  esperada: RespuestaDeDescarga,
  { bytes, tipo }: Descarga,
): void {
  if (!ADMITIDOS[recurso].includes(esperada.tipo) || sinParametros(tipo) !== esperada.tipo) {
    throw new ArchivoImposible('El archivo descargado no es del tipo esperado.');
  }
  if (bytes.size !== esperada.bytes) {
    throw new ArchivoImposible('El archivo descargado está incompleto.');
  }
}

async function pedirDescarga(red: RedDeArchivos, archivoId: string): Promise<RespuestaDeDescarga> {
  try {
    return await red.pedirDescarga(archivoId);
  } catch (error) {
    if (error instanceof ErrorDeApi && error.codigo === 'no_encontrado') {
      throw new ArchivoImposible('Su archivo ya no está en la nube.');
    }
    throw error;
  }
}

/** Trae el archivo de una pista o de una toma que llegó de otro dispositivo. */
export async function bajar(
  { recurso, id, archivoId }: ArchivoGuardado,
  { respaldo, red }: { readonly respaldo: RespaldoLocal; readonly red: RedDeArchivos },
): Promise<void> {
  if (archivoId === null) return;
  const permiso = await pedirDescarga(red, archivoId);
  const descarga = await red.traer(permiso);
  comprobar(recurso, permiso, descarga);
  const archivo = descarga.bytes.slice(0, descarga.bytes.size, permiso.tipo);
  await respaldo.guardarDescarga(recurso, id, { archivoId, archivo });
}
