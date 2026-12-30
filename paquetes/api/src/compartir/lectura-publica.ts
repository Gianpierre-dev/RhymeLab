import type { LetraCompartida } from '@rhymelab/contratos';
import { and, eq, isNull } from 'drizzle-orm';
import { AccesoDeUsuario } from '../bd/acceso-de-usuario';
import type { BaseDeDatos } from '../bd/conexion';
import { ajusteUsuario, enlaceCompartido, letra } from '../bd/esquema';
import { almacenDeLetras } from '../sincronizacion/letras';
import { estaActivo } from './enlaces';
import { resumirToken, sonIguales } from './token';

/*
 * Única lectura de datos sin sesión. De un token salen a lo sumo los campos de
 * `LetraCompartida`, y nada sobre su dueño: revisar aquí cualquier cambio.
 */

const PERFIL_POR_DEFECTO = 'latino';

/**
 * La letra a la que lleva un token, o nada. Las condiciones van en la consulta: un
 * enlace revocado, vencido, inexistente o de una letra eliminada hace el mismo
 * trabajo y da el mismo resultado.
 */
export function leerLetraCompartida(
  bd: BaseDeDatos,
  token: string,
  ahora: Date,
): Promise<LetraCompartida | undefined> {
  const resumen = resumirToken(token);
  const leer = async (tx: BaseDeDatos): Promise<LetraCompartida | undefined> => {
    const [encontrado] = await tx
      .select({ resumen: enlaceCompartido.resumenToken, letra })
      .from(enlaceCompartido)
      .innerJoin(
        letra,
        and(
          eq(letra.usuarioId, enlaceCompartido.usuarioId),
          eq(letra.id, enlaceCompartido.letraId),
          isNull(letra.eliminadoEn),
        ),
      )
      .where(and(eq(enlaceCompartido.resumenToken, resumen), estaActivo(ahora)));
    if (encontrado === undefined || !sonIguales(encontrado.resumen, resumen)) return undefined;

    const delDueno = new AccesoDeUsuario(tx, encontrado.letra.usuarioId);
    const [datos] = await almacenDeLetras.leerDatos(delDueno, [encontrado.letra]);
    if (datos === undefined) return undefined;
    const [ajuste] = await delDueno.buscar(ajusteUsuario, {
      donde: isNull(ajusteUsuario.eliminadoEn),
    });
    const { titulo, texto, rimasManuales, acentosForzados } = datos;
    const perfil = ajuste?.perfil ?? PERFIL_POR_DEFECTO;
    return { titulo, texto, rimasManuales, acentosForzados, perfil };
  };
  // Un solo instante: las correcciones siempre corresponden al texto que las acompaña.
  return bd.transaction(leer, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}
