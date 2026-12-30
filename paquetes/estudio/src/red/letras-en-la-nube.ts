import {
  esquemaRespuestaDeBusqueda,
  esquemaRespuestaDeEnlaceNuevo,
  esquemaRespuestaDeEnlaces,
  esquemaRespuestaDeEstadisticas,
  esquemaRespuestaDeVersiones,
  esquemaVersionDeLetra,
  type DatosDeLetra,
  type EnlaceCompartido,
  type RespuestaDeBusqueda,
  type RespuestaDeEnlaceNuevo,
  type RespuestaDeEstadisticas,
  type Restauracion,
  type ResultadoDeCambio,
  type ResumenDeVersion,
  type VersionDeLetra,
} from '@rhymelab/contratos';
import { ErrorDeApi, pedir, pedirDatos } from './cliente';

/* Lo que solo existe con cuenta: historial, enlaces, búsqueda y estadísticas. */

const rutaDeLetra = (letraId: string) => `/api/letras/${letraId}`;

export async function listarVersiones(letraId: string): Promise<readonly ResumenDeVersion[]> {
  const ruta = `${rutaDeLetra(letraId)}/versiones`;
  return (await pedirDatos(esquemaRespuestaDeVersiones, ruta)).versiones;
}

export function leerVersion(letraId: string, version: number): Promise<VersionDeLetra> {
  return pedirDatos(esquemaVersionDeLetra, `${rutaDeLetra(letraId)}/versiones/${version}`);
}

export async function pedirRestauracion(
  letraId: string,
  version: number,
  versionConocida: number,
): Promise<ResultadoDeCambio<DatosDeLetra>> {
  const cuerpo: Restauracion = { idCambio: crypto.randomUUID(), versionConocida };
  const ruta = `${rutaDeLetra(letraId)}/versiones/${version}/restauracion`;
  const respuesta = await pedir(ruta, { metodo: 'POST', cuerpo });
  if (typeof respuesta === 'object' && respuesta !== null && 'estado' in respuesta) {
    return respuesta as ResultadoDeCambio<DatosDeLetra>;
  }
  throw new ErrorDeApi(502, 'error_interno', 'El servidor respondió algo inesperado.');
}

export async function listarEnlaces(letraId: string): Promise<readonly EnlaceCompartido[]> {
  const ruta = `${rutaDeLetra(letraId)}/enlaces`;
  return (await pedirDatos(esquemaRespuestaDeEnlaces, ruta)).enlaces;
}

export function crearEnlace(
  letraId: string,
  venceEn: string | null,
): Promise<RespuestaDeEnlaceNuevo> {
  const ruta = `${rutaDeLetra(letraId)}/enlaces`;
  return pedirDatos(esquemaRespuestaDeEnlaceNuevo, ruta, { metodo: 'POST', cuerpo: { venceEn } });
}

export async function revocarEnlace(id: string): Promise<void> {
  await pedir(`/api/enlaces/${id}`, { metodo: 'DELETE' });
}

export function buscarEnLaCuenta(
  texto: string,
  desde: number,
  senal: AbortSignal,
): Promise<RespuestaDeBusqueda> {
  const consulta = new URLSearchParams({ texto, desde: `${desde}` });
  return pedirDatos(esquemaRespuestaDeBusqueda, `/api/busqueda?${consulta.toString()}`, { senal });
}

export function pedirEstadisticas(zona: string): Promise<RespuestaDeEstadisticas> {
  const consulta = new URLSearchParams({ zona });
  return pedirDatos(esquemaRespuestaDeEstadisticas, `/api/estadisticas?${consulta.toString()}`);
}
