import { boolean, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { fecha } from './comun';

/** Tablas de Better Auth. Los nombres de propiedad se le indican en `autenticacion.ts`. */
export const usuario = pgTable('usuario', {
  id: uuid('id').primaryKey().defaultRandom(),
  nombre: text('nombre').notNull(),
  email: text('email').notNull().unique(),
  emailVerificado: boolean('email_verificado').notNull().default(false),
  imagen: text('imagen'),
  creadoEn: fecha('creado_en').notNull().defaultNow(),
  actualizadoEn: fecha('actualizado_en').notNull().defaultNow(),
});

function idDeUsuario() {
  return uuid('usuario_id')
    .notNull()
    .references(() => usuario.id, { onDelete: 'cascade' });
}

export const sesion = pgTable(
  'sesion',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: idDeUsuario(),
    token: text('token').notNull().unique(),
    venceEn: fecha('vence_en').notNull(),
    direccionIp: text('direccion_ip'),
    agente: text('agente'),
    creadoEn: fecha('creado_en').notNull().defaultNow(),
    actualizadoEn: fecha('actualizado_en').notNull().defaultNow(),
  },
  (t) => [index('sesion_usuario_idx').on(t.usuarioId)],
);

export const cuenta = pgTable(
  'cuenta',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: idDeUsuario(),
    cuentaExternaId: text('cuenta_externa_id').notNull(),
    proveedorId: text('proveedor_id').notNull(),
    tokenAcceso: text('token_acceso'),
    tokenRenovacion: text('token_renovacion'),
    tokenIdentidad: text('token_identidad'),
    tokenAccesoVenceEn: fecha('token_acceso_vence_en'),
    tokenRenovacionVenceEn: fecha('token_renovacion_vence_en'),
    alcance: text('alcance'),
    /** Resumen de la contraseña calculado por Better Auth. */
    contrasena: text('contrasena'),
    creadoEn: fecha('creado_en').notNull().defaultNow(),
    actualizadoEn: fecha('actualizado_en').notNull().defaultNow(),
  },
  (t) => [index('cuenta_usuario_idx').on(t.usuarioId)],
);

export const verificacion = pgTable(
  'verificacion',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    identificador: text('identificador').notNull(),
    valor: text('valor').notNull(),
    venceEn: fecha('vence_en').notNull(),
    creadoEn: fecha('creado_en').notNull().defaultNow(),
    actualizadoEn: fecha('actualizado_en').notNull().defaultNow(),
  },
  (t) => [index('verificacion_identificador_idx').on(t.identificador)],
);

/** Intentos de ingreso y registro por ventana de tiempo. */
export const limiteIntentos = pgTable(
  'limite_intentos',
  {
    clave: text('clave').primaryKey(),
    cantidad: integer('cantidad').notNull(),
    venceEn: fecha('vence_en').notNull(),
  },
  (t) => [index('limite_intentos_vence_idx').on(t.venceEn)],
);
