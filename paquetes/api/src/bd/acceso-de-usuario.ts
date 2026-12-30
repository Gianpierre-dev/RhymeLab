import { desc, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { BaseDeDatos } from './conexion';
import { consultaDeLetras, type BusquedaDeLetras } from './consulta-de-letras';
import {
  archivo,
  enlaceCompartido,
  letra,
  letraBusqueda,
  letraVersion,
  secuenciaCambios,
  toma,
} from './esquema';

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

/** La última escritura pedida por cada usuario, mientras tenga alguna en curso. */
const turnos = new Map<string, Promise<void>>();

/** Ejecuta la tarea cuando terminen las anteriores del mismo usuario, hayan fallado o no. */
function enTurno<T>(usuarioId: string, tarea: () => Promise<T>): Promise<T> {
  const resultado = (turnos.get(usuarioId) ?? Promise.resolve()).then(tarea);
  const turno = resultado.then(
    () => undefined,
    () => undefined,
  );
  turnos.set(usuarioId, turno);
  void turno.then(() => {
    if (turnos.get(usuarioId) === turno) turnos.delete(usuarioId);
  });
  return resultado;
}

/**
 * Única puerta a los datos de los usuarios. Se construye con el usuario de la
 * sesión y agrega su filtro a cada sentencia; quien la recibe no tiene acceso a
 * la base de datos, así que no puede consultar sin él.
 */
export class AccesoDeUsuario {
  readonly #bd: BaseDeDatos;
  readonly #usuarioId: string;
  readonly #dentroDeTransaccion: boolean;

  constructor(bd: BaseDeDatos, usuarioId: string, dentroDeTransaccion = false) {
    this.#bd = bd;
    this.#usuarioId = usuarioId;
    this.#dentroDeTransaccion = dentroDeTransaccion;
  }

  /**
   * Las transacciones de escritura de un usuario se abren de a una. La base ya las
   * ordena con el bloqueo de su secuencia, pero ahí cada una espera ocupando una
   * conexión: un usuario con muchas escrituras a la vez dejaba sin conexiones a los demás.
   */
  transaccion<T>(tarea: (acceso: AccesoDeUsuario) => Promise<T>): Promise<T> {
    const abrir = () =>
      this.#bd.transaction((tx) => tarea(new AccesoDeUsuario(tx, this.#usuarioId, true)));
    return this.#dentroDeTransaccion ? abrir() : enTurno(this.#usuarioId, abrir);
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

  /** Suma de una columna numérica; 0 si no hay filas. */
  async sumar(tabla: TablaDeUsuario, columna: PgColumn, donde?: SQL): Promise<number> {
    const [fila] = await this.#bd
      .select({ total: sql`coalesce(sum(${columna}), 0)`.mapWith(Number) })
      .from(tabla)
      .where(this.#propias(tabla, donde));
    return fila?.total ?? 0;
  }

  /**
   * Marca como eliminadas las letras vigentes de una libreta. Cada una recibe una
   * versión y un número de cambio propios, para que llegue a los otros dispositivos.
   * También revoca sus enlaces: recuperar una letra no debe volver a publicarla. Y
   * elimina sus tomas, que ocupan espacio.
   */
  async eliminarLetrasDe(libretaId: string, ahora: Date): Promise<void> {
    const vigentes = this.#propias(
      letra,
      sql`${letra.libretaId} = ${libretaId} and ${letra.eliminadoEn} is null`,
    );
    const cantidad = await this.#bd.$count(letra, vigentes);
    if (cantidad === 0) return;
    const idsVigentes = this.#bd.select({ id: letra.id }).from(letra).where(vigentes);
    await this.actualizar(
      enlaceCompartido,
      { revocadoEn: ahora },
      sql`${isNull(enlaceCompartido.revocadoEn)} and ${inArray(enlaceCompartido.letraId, idsVigentes)}`,
    );
    await this.eliminarTomas(inArray(toma.letraId, idsVigentes), ahora);
    await this.#marcarEliminadas(letra, vigentes, cantidad, ahora);
  }

  /** Marca como eliminadas las tomas vigentes que cumplan la condición y suelta sus archivos. */
  async eliminarTomas(donde: SQL, ahora: Date): Promise<void> {
    const vigentes = this.#propias(toma, sql`${donde} and ${toma.eliminadoEn} is null`);
    const cantidad = await this.#bd.$count(toma, vigentes);
    if (cantidad === 0) return;
    const archivos = this.#bd.select({ id: toma.archivoId }).from(toma).where(vigentes);
    await this.actualizar(archivo, { borrarDesde: ahora }, inArray(archivo.id, archivos));
    await this.#bd.update(toma).set({ archivoId: null }).where(vigentes);
    await this.#marcarEliminadas(toma, vigentes, cantidad, ahora);
  }

  /** `cantidad` es la de filas vigentes: cada una recibe su propio número de cambio. */
  async #marcarEliminadas(
    tabla: typeof letra | typeof toma,
    vigentes: SQL,
    cantidad: number,
    ahora: Date,
  ): Promise<void> {
    const anterior = (await this.reservarCambio(cantidad)) - cantidad;
    const numeradas = this.#bd
      .select({
        id: tabla.id,
        lugar: sql<number>`row_number() over (order by ${tabla.cambio})`.as('lugar'),
      })
      .from(tabla)
      .where(vigentes)
      .as('numeradas');
    await this.#bd
      .update(tabla)
      .set({
        version: sql`${tabla.version} + 1`,
        cambio: sql`${anterior}::bigint + ${numeradas.lugar}`,
        actualizadoEn: ahora,
        eliminadoEn: ahora,
      })
      .from(numeradas)
      .where(this.#propias(tabla, eq(tabla.id, numeradas.id)));
  }

  /** Actualiza las palabras por las que se encuentra una letra. Llegan ya normalizadas. */
  async indexarLetra(letraId: string, titulo: string, texto: string): Promise<void> {
    const palabras = sql<string>`setweight(to_tsvector('simple', ${titulo}), 'A') || setweight(to_tsvector('simple', ${texto}), 'B')`;
    await this.#bd
      .insert(letraBusqueda)
      .values({ usuarioId: this.#usuarioId, letraId, palabras })
      .onConflictDoUpdate({
        target: [letraBusqueda.usuarioId, letraBusqueda.letraId],
        set: { palabras: sql`excluded.palabras` },
      });
  }

  async buscarLetras(busqueda: BusquedaDeLetras) {
    return await consultaDeLetras(this.#bd, this.#usuarioId, busqueda);
  }

  /** Versiones de una letra sin su texto, que puede pesar mucho entre todas. */
  async resumirVersiones(letraId: string) {
    return await this.#bd
      .select({
        version: letraVersion.version,
        titulo: letraVersion.titulo,
        creadoEn: letraVersion.creadoEn,
        caracteres: sql`char_length(${letraVersion.texto})`.mapWith(Number),
      })
      .from(letraVersion)
      .where(this.#propias(letraVersion, eq(letraVersion.letraId, letraId)))
      .orderBy(desc(letraVersion.version));
  }

  /** Deja solo las versiones más recientes de una letra y, si se indica, la `protegida`. */
  async descartarVersionesAntiguas(
    letraId: string,
    conservar: number,
    protegida?: number,
  ): Promise<void> {
    const deLaLetra = eq(letraVersion.letraId, letraId);
    const descartables =
      protegida === undefined
        ? deLaLetra
        : sql`${deLaLetra} and ${ne(letraVersion.version, protegida)}`;
    const primeraSobrante = this.#bd
      .select({ version: letraVersion.version })
      .from(letraVersion)
      .where(this.#propias(letraVersion, descartables))
      .orderBy(desc(letraVersion.version))
      .offset(protegida === undefined ? conservar : conservar - 1)
      .limit(1);
    // Si no sobra ninguna, la subconsulta da nulo y no se borra nada.
    await this.eliminar(
      letraVersion,
      sql`${descartables} and ${letraVersion.version} <= (${primeraSobrante})`,
    );
  }

  /** Hasta el final de la transacción, ninguna otra escritura del usuario se intercala. */
  async bloquearEscrituras(): Promise<void> {
    await this.reservarCambio(0);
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
