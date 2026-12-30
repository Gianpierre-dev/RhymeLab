import type {
  DatosDeLetra,
  Restauracion,
  ResultadoDeCambio,
  ResumenDeVersion,
  VersionDeLetra,
} from '@rhymelab/contratos';
import { and, eq } from 'drizzle-orm';
import type { AccesoDeUsuario, Fila } from '../bd/acceso-de-usuario';
import { letraVersion, type letra } from '../bd/esquema';
import { exigirLetraVigente } from '../bd/letra-vigente';
import { ErrorDeApi } from '../http/errores';
import { huellaDe } from '../sincronizacion/huella';
import { almacenDeLetras } from '../sincronizacion/letras';
import type { Sincronizador } from '../sincronizacion/sincronizador';
import { trasladarCorrecciones } from './correcciones';

export type SincronizadorDeLetras = Sincronizador<typeof letra, DatosDeLetra>;

export async function listarVersiones(
  acceso: AccesoDeUsuario,
  letraId: string,
): Promise<ResumenDeVersion[]> {
  await exigirLetraVigente(acceso, letraId);
  const versiones = await acceso.resumirVersiones(letraId);
  return versiones.map(({ creadoEn, ...version }) => ({
    ...version,
    creadoEn: creadoEn.toISOString(),
  }));
}

async function exigirVersion(
  acceso: AccesoDeUsuario,
  letraId: string,
  version: number,
): Promise<Fila<typeof letraVersion>> {
  const [fila] = await acceso.buscar(letraVersion, {
    donde: and(eq(letraVersion.letraId, letraId), eq(letraVersion.version, version)),
  });
  if (fila === undefined) throw new ErrorDeApi('no_encontrado');
  return fila;
}

export async function leerVersion(
  acceso: AccesoDeUsuario,
  letraId: string,
  version: number,
): Promise<VersionDeLetra> {
  await exigirLetraVigente(acceso, letraId);
  const { titulo, texto, creadoEn } = await exigirVersion(acceso, letraId, version);
  return { version, titulo, texto, creadoEn: creadoEn.toISOString() };
}

/**
 * Guarda la letra con el contenido de una versión, como un cambio más: misma regla
 * de versión conocida, de conflicto y de historial que la sincronización.
 */
export async function restaurarVersion(
  acceso: AccesoDeUsuario,
  letras: SincronizadorDeLetras,
  id: string,
  version: number,
  { idCambio, versionConocida }: Restauracion,
): Promise<ResultadoDeCambio<DatosDeLetra>> {
  const datos = await acceso.lecturaCoherente(async (lectura) => {
    const vigente = await exigirLetraVigente(lectura, id);
    const { titulo, texto } = await exigirVersion(lectura, id, version);
    const [actual] = await almacenDeLetras.leerDatos(lectura, [vigente]);
    if (actual === undefined) throw new ErrorDeApi('no_encontrado');
    return { ...actual, ...trasladarCorrecciones(actual.texto, texto, actual), titulo, texto };
  });

  // Los datos dependen de cómo esté la letra; la huella, solo de lo que se pidió.
  const pedido = { idCambio, id, versionConocida, eliminado: false } as const;
  const huella = huellaDe({ ...pedido, datos: { restaurar: version } });
  return letras.enviarUno(acceso, { ...pedido, datos }, huella);
}
