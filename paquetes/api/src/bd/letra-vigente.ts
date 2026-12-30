import { and, eq, isNull } from 'drizzle-orm';
import { ErrorDeApi } from '../http/errores';
import type { AccesoDeUsuario, Fila } from './acceso-de-usuario';
import { letra } from './esquema';

/** La letra del usuario, o un 404 si no existe, está eliminada o es de otro. */
export async function exigirLetraVigente(
  acceso: AccesoDeUsuario,
  id: string,
): Promise<Fila<typeof letra>> {
  const [fila] = await acceso.buscar(letra, {
    donde: and(eq(letra.id, id), isNull(letra.eliminadoEn)),
  });
  if (fila === undefined) throw new ErrorDeApi('no_encontrado');
  return fila;
}
