import { MODOS_DE_ENTRENAMIENTO, UNIDADES_DE_CAMBIO } from '@rhymelab/contratos';
import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { usuario } from './autenticacion';
import { esUnoDe, fecha, marcasDeSincronizacion } from './comun';
import { letra } from './escritura';

/* `pista` y `toma` son de la fase 9: todavía no tienen rutas. */

function dueno() {
  return uuid('usuario_id')
    .notNull()
    .references(() => usuario.id, { onDelete: 'cascade' });
}

function archivoEnLaNube() {
  return {
    /** Clave del objeto en el almacenamiento. */
    claveArchivo: text('clave_archivo').notNull().unique(),
    nombre: text('nombre').notNull(),
    tipoMime: text('tipo_mime').notNull(),
    tamanoBytes: bigint('tamano_bytes', { mode: 'number' }).notNull(),
    duracionMs: integer('duracion_ms').notNull(),
  };
}

export const pista = pgTable(
  'pista',
  {
    usuarioId: dueno(),
    id: uuid('id').notNull(),
    ...archivoEnLaNube(),
    bpm: doublePrecision('bpm').notNull(),
    compasPulsos: integer('compas_pulsos').notNull(),
    compasFigura: integer('compas_figura').notNull(),
    primerTiempoMs: doublePrecision('primer_tiempo_ms').notNull(),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'pista_pk', columns: [t.usuarioId, t.id] }),
    uniqueIndex('pista_cambio_idx').on(t.usuarioId, t.cambio),
    check('pista_bpm_valido', sql`${t.bpm} > 0`),
    check('pista_tamano_valido', sql`${t.tamanoBytes} >= 0`),
  ],
);

export const toma = pgTable(
  'toma',
  {
    usuarioId: dueno(),
    id: uuid('id').notNull(),
    letraId: uuid('letra_id').notNull(),
    pistaId: uuid('pista_id'),
    ...archivoEnLaNube(),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'toma_pk', columns: [t.usuarioId, t.id] }),
    foreignKey({
      name: 'toma_letra_fk',
      columns: [t.usuarioId, t.letraId],
      foreignColumns: [letra.usuarioId, letra.id],
    }).onDelete('cascade'),
    // La migración limita el `set null` a `pista_id`; Drizzle no sabe expresarlo.
    foreignKey({
      name: 'toma_pista_fk',
      columns: [t.usuarioId, t.pistaId],
      foreignColumns: [pista.usuarioId, pista.id],
    }).onDelete('set null'),
    uniqueIndex('toma_cambio_idx').on(t.usuarioId, t.cambio),
    index('toma_letra_idx').on(t.usuarioId, t.letraId),
    check('toma_tamano_valido', sql`${t.tamanoBytes} >= 0`),
  ],
);

export const estimulo = pgTable(
  'estimulo',
  {
    usuarioId: dueno(),
    id: uuid('id').notNull(),
    modo: text('modo', { enum: MODOS_DE_ENTRENAMIENTO }).notNull(),
    texto: text('texto').notNull(),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'estimulo_pk', columns: [t.usuarioId, t.id] }),
    uniqueIndex('estimulo_cambio_idx').on(t.usuarioId, t.cambio),
    check('estimulo_modo_valido', esUnoDe(t.modo, MODOS_DE_ENTRENAMIENTO)),
  ],
);

export const sesionEntrenamiento = pgTable(
  'sesion_entrenamiento',
  {
    usuarioId: dueno(),
    id: uuid('id').notNull(),
    modo: text('modo', { enum: MODOS_DE_ENTRENAMIENTO }).notNull(),
    /** Cada cuánto cambiaba el estímulo. */
    intervaloUnidad: text('intervalo_unidad', { enum: UNIDADES_DE_CAMBIO }).notNull(),
    intervaloCada: integer('intervalo_cada').notNull(),
    iniciadaEn: fecha('iniciada_en').notNull(),
    finalizadaEn: fecha('finalizada_en').notNull(),
    duracionSegundos: integer('duracion_segundos').notNull(),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'sesion_entrenamiento_pk', columns: [t.usuarioId, t.id] }),
    uniqueIndex('sesion_entrenamiento_cambio_idx').on(t.usuarioId, t.cambio),
    index('sesion_entrenamiento_inicio_idx').on(t.usuarioId, t.iniciadaEn),
    check('sesion_entrenamiento_modo_valido', esUnoDe(t.modo, MODOS_DE_ENTRENAMIENTO)),
    check('sesion_entrenamiento_unidad_valida', esUnoDe(t.intervaloUnidad, UNIDADES_DE_CAMBIO)),
    check('sesion_entrenamiento_intervalo_valido', sql`${t.intervaloCada} > 0`),
    check('sesion_entrenamiento_duracion_valida', sql`${t.duracionSegundos} >= 0`),
  ],
);

/** Estímulos que se mostraron en una sesión. */
export const sesionEstimulo = pgTable(
  'sesion_estimulo',
  {
    usuarioId: uuid('usuario_id').notNull(),
    sesionId: uuid('sesion_id').notNull(),
    orden: integer('orden').notNull(),
    texto: text('texto').notNull(),
  },
  (t) => [
    primaryKey({ name: 'sesion_estimulo_pk', columns: [t.usuarioId, t.sesionId, t.orden] }),
    foreignKey({
      name: 'sesion_estimulo_sesion_fk',
      columns: [t.usuarioId, t.sesionId],
      foreignColumns: [sesionEntrenamiento.usuarioId, sesionEntrenamiento.id],
    }).onDelete('cascade'),
  ],
);

export const enlaceCompartido = pgTable(
  'enlace_compartido',
  {
    usuarioId: dueno(),
    id: uuid('id').notNull(),
    letraId: uuid('letra_id').notNull(),
    /** SHA-256 del token: con lo que hay en esta tabla no se puede abrir un enlace. */
    resumenToken: text('resumen_token').notNull().unique(),
    creadoEn: fecha('creado_en').notNull(),
    venceEn: fecha('vence_en'),
    revocadoEn: fecha('revocado_en'),
  },
  (t) => [
    primaryKey({ name: 'enlace_compartido_pk', columns: [t.usuarioId, t.id] }),
    foreignKey({
      name: 'enlace_compartido_letra_fk',
      columns: [t.usuarioId, t.letraId],
      foreignColumns: [letra.usuarioId, letra.id],
    }).onDelete('cascade'),
    index('enlace_compartido_letra_idx').on(t.usuarioId, t.letraId),
  ],
);
