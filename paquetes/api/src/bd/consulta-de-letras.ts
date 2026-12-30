import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { BaseDeDatos } from './conexion';
import { letra, letraBusqueda } from './esquema';

export interface BusquedaDeLetras {
  /** Palabras ya normalizadas. */
  readonly terminos: string;
  readonly desde: number;
  readonly limite: number;
}

/**
 * Letras vigentes de un usuario que contienen todas las palabras, de la más a la
 * menos relevante. `plainto_tsquery` no interpreta operadores. Sin ejecutar, para
 * poder examinar su plan; se usa a través de `AccesoDeUsuario`.
 */
export function consultaDeLetras(
  bd: BaseDeDatos,
  usuarioId: string,
  { terminos, desde, limite }: BusquedaDeLetras,
) {
  const buscadas = sql`plainto_tsquery('simple', ${terminos})`;
  return bd
    .select({
      id: letra.id,
      libretaId: letra.libretaId,
      titulo: letra.titulo,
      texto: letra.texto,
      actualizadoEn: letra.actualizadoEn,
    })
    .from(letraBusqueda)
    .innerJoin(
      letra,
      and(eq(letra.usuarioId, letraBusqueda.usuarioId), eq(letra.id, letraBusqueda.letraId)),
    )
    .where(
      and(
        eq(letraBusqueda.usuarioId, usuarioId),
        isNull(letra.eliminadoEn),
        sql`${letraBusqueda.palabras} @@ ${buscadas}`,
      ),
    )
    .orderBy(
      sql`ts_rank(${letraBusqueda.palabras}, ${buscadas}) desc`,
      desc(letra.actualizadoEn),
      letra.id,
    )
    .offset(desde)
    .limit(limite);
}
