import {
  CLASES_DE_ARCHIVO,
  MODOS_DE_ENTRENAMIENTO,
  UNIDADES_DE_CAMBIO,
  type DatosDePista,
} from '@rhymelab/contratos';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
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

function dueno() {
  return uuid('usuario_id')
    .notNull()
    .references(() => usuario.id, { onDelete: 'cascade' });
}

function rejilla() {
  return {
    bpm: doublePrecision('bpm').notNull(),
    compasPulsos: integer('compas_pulsos').notNull(),
    compasFigura: integer('compas_figura').$type<DatosDePista['compas']['figura']>().notNull(),
    primerTiempoSegundos: doublePrecision('primer_tiempo_segundos').notNull(),
  };
}

/**
 * Un objeto del almacenamiento, desde que se pide subirlo hasta que se borra. Pasa por
 * cuatro estados: reservado (`confirmado_en` nulo), confirmado sin usar (con `vence_en`),
 * en uso por una pista o una toma (`vence_en` nulo) y por borrar (`borrar_desde`).
 */
export const archivo = pgTable(
  'archivo',
  {
    usuarioId: dueno(),
    id: uuid('id').notNull(),
    /** Clave del objeto. La genera el servidor. */
    clave: text('clave').notNull().unique(),
    clase: text('clase', { enum: CLASES_DE_ARCHIVO }).notNull(),
    /** Con el que se descarga, ya saneado. */
    nombre: text('nombre').notNull(),
    tipoMime: text('tipo_mime').notNull(),
    /** Lo que ocupa. Pasa a 0 al borrar su objeto cuando ya no se puede volver a subir. */
    tamanoBytes: bigint('tamano_bytes', { mode: 'number' }).notNull(),
    creadoEn: fecha('creado_en').notNull(),
    confirmadoEn: fecha('confirmado_en'),
    /** Cuándo se descarta si nadie lo usa. */
    venceEn: fecha('vence_en'),
    /** Desde cuándo toca intentar borrar su objeto. Con este dato ya no se puede usar. */
    borrarDesde: fecha('borrar_desde'),
  },
  (t) => [
    primaryKey({ name: 'archivo_pk', columns: [t.usuarioId, t.id] }),
    check('archivo_clase_valida', esUnoDe(t.clase, CLASES_DE_ARCHIVO)),
    check('archivo_tamano_valido', sql`${t.tamanoBytes} >= 0`),
    check('archivo_reserva_vence', sql`${t.confirmadoEn} is not null or ${t.venceEn} is not null`),
  ],
);

/** Nulo solo en los registros eliminados, que sueltan su archivo. */
const archivoId = () => uuid('archivo_id');

export const pista = pgTable(
  'pista',
  {
    usuarioId: dueno(),
    id: uuid('id').notNull(),
    archivoId: archivoId(),
    nombre: text('nombre').notNull(),
    duracionSegundos: doublePrecision('duracion_segundos').notNull(),
    ...rejilla(),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'pista_pk', columns: [t.usuarioId, t.id] }),
    foreignKey({
      name: 'pista_archivo_fk',
      columns: [t.usuarioId, t.archivoId],
      foreignColumns: [archivo.usuarioId, archivo.id],
    }),
    uniqueIndex('pista_archivo_idx').on(t.usuarioId, t.archivoId),
    uniqueIndex('pista_cambio_idx').on(t.usuarioId, t.cambio),
    check('pista_bpm_valido', sql`${t.bpm} > 0`),
  ],
);

export const toma = pgTable(
  'toma',
  {
    usuarioId: dueno(),
    id: uuid('id').notNull(),
    letraId: uuid('letra_id').notNull(),
    archivoId: archivoId(),
    duracionSegundos: doublePrecision('duracion_segundos').notNull(),
    inicioDePista: doublePrecision('inicio_de_pista').notNull(),
    latencia: doublePrecision('latencia').notNull(),
    desfase: integer('desfase').notNull(),
    grabadaEn: fecha('grabada_en').notNull(),
    /** Pista sobre la que se grabó; nulas las dos si fue el beat sintetizado. */
    beatNombre: text('beat_nombre'),
    beatDuracion: doublePrecision('beat_duracion'),
    ...rejilla(),
    loopActivo: boolean('loop_activo').notNull(),
    loopCompasInicial: integer('loop_compas_inicial').notNull(),
    loopCompases: integer('loop_compases').notNull(),
    velocidad: doublePrecision('velocidad').notNull(),
    tono: doublePrecision('tono').notNull(),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'toma_pk', columns: [t.usuarioId, t.id] }),
    foreignKey({
      name: 'toma_letra_fk',
      columns: [t.usuarioId, t.letraId],
      foreignColumns: [letra.usuarioId, letra.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'toma_archivo_fk',
      columns: [t.usuarioId, t.archivoId],
      foreignColumns: [archivo.usuarioId, archivo.id],
    }),
    uniqueIndex('toma_archivo_idx').on(t.usuarioId, t.archivoId),
    uniqueIndex('toma_cambio_idx').on(t.usuarioId, t.cambio),
    index('toma_letra_idx').on(t.usuarioId, t.letraId),
    check('toma_bpm_valido', sql`${t.bpm} > 0`),
    check('toma_beat_valido', sql`(${t.beatNombre} is null) = (${t.beatDuracion} is null)`),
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
