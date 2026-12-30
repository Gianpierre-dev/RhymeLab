import { RECURSOS } from '@rhymelab/contratos';
import { bigint, check, index, integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { usuario } from './autenticacion';
import { esUnoDe, fecha } from './comun';

/**
 * Último número de cambio de cada usuario. Su fila se bloquea durante cada
 * escritura: los cambios de un usuario se confirman en el mismo orden en que se
 * numeran, y un cursor nunca se salta uno que aún no se había confirmado.
 */
export const secuenciaCambios = pgTable('secuencia_cambios', {
  usuarioId: uuid('usuario_id')
    .primaryKey()
    .references(() => usuario.id, { onDelete: 'cascade' }),
  ultimo: bigint('ultimo', { mode: 'number' }).notNull(),
});

/** Cambios ya guardados, para responder lo mismo si el cliente los reenvía. */
export const cambioAplicado = pgTable(
  'cambio_aplicado',
  {
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'cascade' }),
    id: uuid('id').notNull(),
    recurso: text('recurso', { enum: RECURSOS }).notNull(),
    registroId: uuid('registro_id').notNull(),
    version: integer('version').notNull(),
    /** Letra creada, si el cambio terminó en una copia en conflicto. */
    copiaId: uuid('copia_id'),
    /** Resumen del contenido del cambio; nulo en los guardados antes de esta columna. */
    huella: text('huella'),
    creadoEn: fecha('creado_en').notNull(),
  },
  (t) => [
    primaryKey({ name: 'cambio_aplicado_pk', columns: [t.usuarioId, t.id] }),
    index('cambio_aplicado_fecha_idx').on(t.usuarioId, t.creadoEn),
    check('cambio_aplicado_recurso_valido', esUnoDe(t.recurso, RECURSOS)),
  ],
);
