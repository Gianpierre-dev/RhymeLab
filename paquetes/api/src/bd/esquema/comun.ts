import { sql, type SQL } from 'drizzle-orm';
import { bigint, integer, timestamp, type AnyPgColumn } from 'drizzle-orm/pg-core';

export function fecha(nombre: string) {
  return timestamp(nombre, { withTimezone: true, mode: 'date' });
}

/** Marcas que llevan todos los recursos sincronizados. */
export function marcasDeSincronizacion() {
  return {
    version: integer('version').notNull(),
    /** Posición en la secuencia de cambios del usuario: es el cursor que recibe el cliente. */
    cambio: bigint('cambio', { mode: 'number' }).notNull(),
    creadoEn: fecha('creado_en').notNull(),
    actualizadoEn: fecha('actualizado_en').notNull(),
    /** Borrado lógico, para que el borrado llegue a los otros dispositivos. */
    eliminadoEn: fecha('eliminado_en'),
  };
}

/** Condición `CHECK` de una columna con valores cerrados. */
export function esUnoDe(columna: AnyPgColumn, valores: readonly string[]): SQL {
  const lista = valores.map((valor) => `'${valor}'`).join(', ');
  return sql`${columna} in (${sql.raw(lista)})`;
}
