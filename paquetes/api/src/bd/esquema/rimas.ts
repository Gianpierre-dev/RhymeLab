import { IDIOMAS_DE_RIMA } from '@rhymelab/contratos';
import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, primaryKey, smallint, text } from 'drizzle-orm/pg-core';
import { esUnoDe } from './comun';

/**
 * Palabras que se pueden sugerir, con sus claves de rima. Es común a todos los
 * usuarios y solo la escribe `cargar:rimas`.
 */
export const palabraRima = pgTable(
  'palabra_rima',
  {
    palabra: text('palabra').notNull(),
    idioma: text('idioma', { enum: IDIOMAS_DE_RIMA }).notNull(),
    silabas: smallint('silabas').notNull(),
    claveConsonante: text('clave_consonante').notNull(),
    /** Vocales desde la última tónica, que va en mayúscula. */
    claveAsonante: text('clave_asonante').notNull(),
    /** Mayor cuanto más usual. Es una estimación: solo sirve para ordenar. */
    frecuencia: integer('frecuencia').notNull(),
  },
  (t) => [
    primaryKey({ name: 'palabra_rima_pk', columns: [t.palabra, t.idioma] }),
    // Dan las filas ya ordenadas; idioma y sílabas filtran sin leer la tabla.
    index('palabra_rima_consonante_idx').on(
      t.claveConsonante,
      t.frecuencia.desc(),
      t.palabra,
      t.idioma,
      t.silabas,
    ),
    index('palabra_rima_asonante_idx').on(
      t.claveAsonante,
      t.frecuencia.desc(),
      t.palabra,
      t.idioma,
      t.silabas,
    ),
    check('palabra_rima_idioma_valido', esUnoDe(t.idioma, IDIOMAS_DE_RIMA)),
    check('palabra_rima_silabas_validas', sql`${t.silabas} > 0`),
  ],
);
