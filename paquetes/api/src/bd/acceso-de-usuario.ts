import { desc, eq, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { BaseDeDatos } from './conexion';
import { letra, letraVersion, secuenciaCambios } from './esquema';

/** Tabla cuyas filas pertenecen a un usuario. */
export type TablaDeUsuario = PgTable & { readonly usuarioId: PgColumn };

export type Fila<T extends TablaDeUsuario> = T['$inferSelect'];
/** Una fila sin su dueño: lo pone siempre `AccesoDeUsuario`. */
export type FilaNueva<T extends TablaDeUsuario> = Omit<T['$inferInsert'], 'usuarioId'>;

interface OpcionesDeBusqueda {
  readonly donde?: SQL;
  readonly orden?: SQL;
  readonly limite?: number;
}

/** Postgres admite 65 535 parámetros por sentencia. */
const FILAS_POR_INSERCION = 1_000;

/**
 * Única puerta a los datos de los usuarios. Se construye con el usuario de la
 * sesión y agrega su filtro a cada sentencia; quien la recibe no tiene acceso a
 * la base de datos, así que no puede consultar sin él.
 */
export class AccesoDeUsuario {
  readonly #bd: BaseDeDatos;
  readonly #usuarioId: string;

  constructor(bd: BaseDeDatos, usuarioId: string) {
    this.#bd = bd;
    this.#usuarioId = usuarioId;
  }

  transaccion<T>(tarea: (acceso: AccesoDeUsuario) => Promise<T>): Promise<T> {
    return this.#bd.transaction((tx) => tarea(new AccesoDeUsuario(tx, this.#usuarioId)));
  }

  /** Varias lecturas que ven los datos en un mismo instante. */
  lecturaCoherente<T>(tarea: (acceso: AccesoDeUsuario) => Promise<T>): Promise<T> {
    return this.#bd.transaction((tx) => tarea(new AccesoDeUsuario(tx, this.#usuarioId)), {
      isolationLevel: 'repeatable read',
      accessMode: 'read only',
    });
  }

  async buscar<T extends TablaDeUsuario>(
    tabla: T,
    { donde, orden, limite }: OpcionesDeBusqueda = {},
  ): Promise<Fila<T>[]> {
    let consulta = this.#bd
      .select()
      .from(tabla as PgTable)
      .where(this.#propias(tabla, donde))
      .$dynamic();
    if (orden !== undefined) consulta = consulta.orderBy(orden);
    if (limite !== undefined) consulta = consulta.limit(limite);
    return await consulta;
  }

  async insertar<T extends TablaDeUsuario>(
    tabla: T,
    filas: readonly FilaNueva<T>[],
  ): Promise<void> {
    for (let i = 0; i < filas.length; i += FILAS_POR_INSERCION) {
      const conDueno = filas
        .slice(i, i + FILAS_POR_INSERCION)
        .map((fila): T['$inferInsert'] => ({ ...fila, usuarioId: this.#usuarioId }));
      await this.#bd.insert(tabla).values(conDueno);
    }
  }

  async actualizar<T extends TablaDeUsuario>(
    tabla: T,
    valores: Partial<FilaNueva<T>>,
    donde: SQL,
  ): Promise<void> {
    const conDueno = { ...valores, usuarioId: this.#usuarioId };
    await this.#bd
      .update(tabla)
      .set(conDueno)
      .where(this.#propias(tabla, donde));
  }

  async eliminar(tabla: TablaDeUsuario, donde: SQL): Promise<void> {
    await this.#bd.delete(tabla).where(this.#propias(tabla, donde));
  }

  contar(tabla: TablaDeUsuario, donde?: SQL): Promise<number> {
    return this.#bd.$count(tabla, this.#propias(tabla, donde));
  }

  /**
   * Marca como eliminadas las letras vigentes de una libreta. Cada una recibe una
   * versión y un número de cambio propios, para que llegue a los otros dispositivos.
   */
  async eliminarLetrasDe(libretaId: string, ahora: Date): Promise<void> {
    const vigentes = this.#propias(
      letra,
      sql`${letra.libretaId} = ${libretaId} and ${letra.eliminadoEn} is null`,
    );
    const cantidad = await this.#bd.$count(letra, vigentes);
    if (cantidad === 0) return;
    const anterior = (await this.reservarCambio(cantidad)) - cantidad;

    const numeradas = this.#bd
      .select({
        id: letra.id,
        lugar: sql<number>`row_number() over (order by ${letra.cambio})`.as('lugar'),
      })
      .from(letra)
      .where(vigentes)
      .as('numeradas');
    await this.#bd
      .update(letra)
      .set({
        version: sql`${letra.version} + 1`,
        cambio: sql`${anterior}::bigint + ${numeradas.lugar}`,
        actualizadoEn: ahora,
        eliminadoEn: ahora,
      })
      .from(numeradas)
      .where(this.#propias(letra, eq(letra.id, numeradas.id)));
  }

  /** Deja solo las versiones más recientes de una letra. */
  async descartarVersionesAntiguas(letraId: string, conservar: number): Promise<void> {
    const deLaLetra = eq(letraVersion.letraId, letraId);
    const primeraSobrante = this.#bd
      .select({ version: letraVersion.version })
      .from(letraVersion)
      .where(this.#propias(letraVersion, deLaLetra))
      .orderBy(desc(letraVersion.version))
      .offset(conservar)
      .limit(1);
    // Si no sobra ninguna, la subconsulta da nulo y no se borra nada.
    await this.eliminar(
      letraVersion,
      sql`${deLaLetra} and ${letraVersion.version} <= (${primeraSobrante})`,
    );
  }

  /**
   * Reserva números de la secuencia de cambios y devuelve el último. Bloquea la
   * secuencia hasta el final de la transacción: las escrituras de un usuario
   * ocurren de a una.
   */
  async reservarCambio(cantidad = 1): Promise<number> {
    const [fila] = await this.#bd
      .insert(secuenciaCambios)
      .values({ usuarioId: this.#usuarioId, ultimo: cantidad })
      .onConflictDoUpdate({
        target: secuenciaCambios.usuarioId,
        set: { ultimo: sql`${secuenciaCambios.ultimo} + excluded.ultimo` },
      })
      .returning();
    if (fila === undefined) throw new Error('No se pudo reservar el número de cambio');
    return fila.ultimo;
  }

  /** Los paréntesis evitan que un `or` en la condición recibida anule el filtro. */
  #propias(tabla: TablaDeUsuario, donde: SQL | undefined): SQL {
    const delUsuario = eq(tabla.usuarioId, this.#usuarioId);
    return donde === undefined ? delUsuario : sql`${delUsuario} and (${donde})`;
  }
}
