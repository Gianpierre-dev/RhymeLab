import { PERFILES_FONETICOS, TOLERANCIAS, VOCALES } from '@rhymelab/contratos';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { usuario } from './autenticacion';
import { esUnoDe, fecha, marcasDeSincronizacion } from './comun';

/*
 * Los identificadores los genera el cliente, así que la clave de cada registro
 * incluye a su dueño: el identificador de otro usuario nunca choca con el propio
 * ni revela que existe, y ninguna fila puede apuntar a datos ajenos.
 */

export const libreta = pgTable(
  'libreta',
  {
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'cascade' }),
    id: uuid('id').notNull(),
    nombre: text('nombre').notNull(),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'libreta_pk', columns: [t.usuarioId, t.id] }),
    uniqueIndex('libreta_cambio_idx').on(t.usuarioId, t.cambio),
  ],
);

export const pronunciacionUsuario = pgTable(
  'pronunciacion_usuario',
  {
    usuarioId: uuid('usuario_id').notNull(),
    libretaId: uuid('libreta_id').notNull(),
    palabra: text('palabra').notNull(),
    /** Posición en el diccionario, para devolverlo en el mismo orden. */
    orden: integer('orden').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'pronunciacion_usuario_pk',
      columns: [t.usuarioId, t.libretaId, t.palabra],
    }),
    foreignKey({
      name: 'pronunciacion_usuario_libreta_fk',
      columns: [t.usuarioId, t.libretaId],
      foreignColumns: [libreta.usuarioId, libreta.id],
    }).onDelete('cascade'),
  ],
);

export const pronunciacionSilaba = pgTable(
  'pronunciacion_silaba',
  {
    usuarioId: uuid('usuario_id').notNull(),
    libretaId: uuid('libreta_id').notNull(),
    palabra: text('palabra').notNull(),
    orden: integer('orden').notNull(),
    fonemas: text('fonemas').notNull(),
    nucleo: text('nucleo', { enum: VOCALES }).notNull(),
    tonica: boolean('tonica').notNull(),
    letras: integer('letras').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'pronunciacion_silaba_pk',
      columns: [t.usuarioId, t.libretaId, t.palabra, t.orden],
    }),
    foreignKey({
      name: 'pronunciacion_silaba_palabra_fk',
      columns: [t.usuarioId, t.libretaId, t.palabra],
      foreignColumns: [
        pronunciacionUsuario.usuarioId,
        pronunciacionUsuario.libretaId,
        pronunciacionUsuario.palabra,
      ],
    }).onDelete('cascade'),
    check('pronunciacion_silaba_nucleo_valido', esUnoDe(t.nucleo, VOCALES)),
  ],
);

export const letra = pgTable(
  'letra',
  {
    usuarioId: uuid('usuario_id').notNull(),
    id: uuid('id').notNull(),
    libretaId: uuid('libreta_id').notNull(),
    titulo: text('titulo').notNull(),
    texto: text('texto').notNull(),
    /** Letra original, si esta es una copia en conflicto. */
    copiaDe: uuid('copia_de'),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'letra_pk', columns: [t.usuarioId, t.id] }),
    foreignKey({
      name: 'letra_libreta_fk',
      columns: [t.usuarioId, t.libretaId],
      foreignColumns: [libreta.usuarioId, libreta.id],
    }).onDelete('cascade'),
    // La migración limita el `set null` a `copia_de`; Drizzle no sabe expresarlo.
    foreignKey({
      name: 'letra_copia_de_fk',
      columns: [t.usuarioId, t.copiaDe],
      foreignColumns: [t.usuarioId, t.id],
    }).onDelete('set null'),
    uniqueIndex('letra_cambio_idx').on(t.usuarioId, t.cambio),
  ],
);

function claveDeLetra() {
  return { usuarioId: uuid('usuario_id').notNull(), letraId: uuid('letra_id').notNull() };
}

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/**
 * Palabras de cada letra, para buscarlas. Va aparte de `letra` para que leer una
 * letra no traiga también su índice. La escribe `AccesoDeUsuario.indexarLetra`.
 */
export const letraBusqueda = pgTable(
  'letra_busqueda',
  { ...claveDeLetra(), palabras: tsvector('palabras').notNull() },
  (t) => [
    primaryKey({ name: 'letra_busqueda_pk', columns: [t.usuarioId, t.letraId] }),
    foreignKey({
      name: 'letra_busqueda_letra_fk',
      columns: [t.usuarioId, t.letraId],
      foreignColumns: [letra.usuarioId, letra.id],
    }).onDelete('cascade'),
    index('letra_busqueda_palabras_idx').using('gin', t.palabras),
  ],
);

export const letraVersion = pgTable(
  'letra_version',
  {
    ...claveDeLetra(),
    version: integer('version').notNull(),
    titulo: text('titulo').notNull(),
    texto: text('texto').notNull(),
    creadoEn: fecha('creado_en').notNull(),
  },
  (t) => [
    primaryKey({ name: 'letra_version_pk', columns: [t.usuarioId, t.letraId, t.version] }),
    foreignKey({
      name: 'letra_version_letra_fk',
      columns: [t.usuarioId, t.letraId],
      foreignColumns: [letra.usuarioId, letra.id],
    }).onDelete('cascade'),
  ],
);

export const rimaManual = pgTable(
  'rima_manual',
  { ...claveDeLetra(), orden: integer('orden').notNull() },
  (t) => [
    primaryKey({ name: 'rima_manual_pk', columns: [t.usuarioId, t.letraId, t.orden] }),
    foreignKey({
      name: 'rima_manual_letra_fk',
      columns: [t.usuarioId, t.letraId],
      foreignColumns: [letra.usuarioId, letra.id],
    }).onDelete('cascade'),
  ],
);

export const rimaManualRango = pgTable(
  'rima_manual_rango',
  {
    ...claveDeLetra(),
    rimaOrden: integer('rima_orden').notNull(),
    orden: integer('orden').notNull(),
    inicio: integer('inicio').notNull(),
    fin: integer('fin').notNull(),
  },
  (t) => [
    primaryKey({
      name: 'rima_manual_rango_pk',
      columns: [t.usuarioId, t.letraId, t.rimaOrden, t.orden],
    }),
    foreignKey({
      name: 'rima_manual_rango_rima_fk',
      columns: [t.usuarioId, t.letraId, t.rimaOrden],
      foreignColumns: [rimaManual.usuarioId, rimaManual.letraId, rimaManual.orden],
    }).onDelete('cascade'),
    check('rima_manual_rango_valido', sql`${t.inicio} >= 0 and ${t.inicio} < ${t.fin}`),
  ],
);

export const acentoForzado = pgTable(
  'acento_forzado',
  {
    ...claveDeLetra(),
    orden: integer('orden').notNull(),
    inicio: integer('inicio').notNull(),
    fin: integer('fin').notNull(),
    /** Índice de la sílaba tónica; nulo si la palabra no tiene. */
    tonica: integer('tonica'),
  },
  (t) => [
    primaryKey({ name: 'acento_forzado_pk', columns: [t.usuarioId, t.letraId, t.orden] }),
    foreignKey({
      name: 'acento_forzado_letra_fk',
      columns: [t.usuarioId, t.letraId],
      foreignColumns: [letra.usuarioId, letra.id],
    }).onDelete('cascade'),
    check('acento_forzado_valido', sql`${t.inicio} >= 0 and ${t.inicio} < ${t.fin}`),
  ],
);

export const ajusteUsuario = pgTable(
  'ajuste_usuario',
  {
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuario.id, { onDelete: 'cascade' }),
    id: uuid('id').notNull(),
    perfil: text('perfil', { enum: PERFILES_FONETICOS }).notNull(),
    tolerancia: text('tolerancia', { enum: TOLERANCIAS }).notNull(),
    /** Versos de distancia; nulo equivale a toda la letra. */
    alcanceVersos: integer('alcance_versos'),
    ...marcasDeSincronizacion(),
  },
  (t) => [
    primaryKey({ name: 'ajuste_usuario_pk', columns: [t.usuarioId, t.id] }),
    unique('ajuste_usuario_unico').on(t.usuarioId),
    check('ajuste_usuario_perfil_valido', esUnoDe(t.perfil, PERFILES_FONETICOS)),
    check('ajuste_usuario_tolerancia_valida', esUnoDe(t.tolerancia, TOLERANCIAS)),
  ],
);
