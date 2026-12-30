import type { ConsultaDeRimas, SugerenciaDeRima } from '@rhymelab/contratos';
import { and, eq, ne, sql } from 'drizzle-orm';
import type { BaseDeDatos } from '../bd/conexion';
import { palabraRima } from '../bd/esquema';

/** Sin ejecutar, para poder examinar su plan. */
export function consultaDeSugerencias(
  bd: BaseDeDatos,
  { clave, tipo, idioma, silabas, excluir, limite }: ConsultaDeRimas,
) {
  const columnaDeClave =
    tipo === 'consonante' ? palabraRima.claveConsonante : palabraRima.claveAsonante;

  return bd
    .select({
      palabra: palabraRima.palabra,
      idioma: palabraRima.idioma,
      silabas: palabraRima.silabas,
      claveConsonante: palabraRima.claveConsonante,
    })
    .from(palabraRima)
    .where(
      and(
        eq(columnaDeClave, clave),
        idioma === undefined ? undefined : eq(palabraRima.idioma, idioma),
        silabas === undefined ? undefined : eq(palabraRima.silabas, silabas),
        excluir === undefined ? undefined : ne(palabraRima.palabra, excluir),
      ),
    )
    // `nulls last` es el orden de los índices; sin él, la base tendría que ordenar.
    .orderBy(sql`${palabraRima.frecuencia} desc nulls last`, palabraRima.palabra)
    .limit(limite);
}

/** Palabras que comparten la clave, de la más a la menos usual. */
export async function buscarSugerencias(
  bd: BaseDeDatos,
  consulta: ConsultaDeRimas,
): Promise<SugerenciaDeRima[]> {
  return await consultaDeSugerencias(bd, consulta);
}
