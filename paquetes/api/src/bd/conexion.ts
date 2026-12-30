import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as esquema from './esquema';

/** Base de datos sin atarse al controlador: Postgres en el servidor, PGlite en las pruebas. */
export type BaseDeDatos = PgDatabase<PgQueryResultHKT, typeof esquema>;

interface OpcionesDeConexion {
  readonly url: string;
  readonly conexiones: number;
}

export function conectar({ url, conexiones }: OpcionesDeConexion) {
  const cliente = postgres(url, {
    max: conexiones,
    idle_timeout: 60,
    connect_timeout: 10,
    // Por defecto van a la consola, y un aviso de búsqueda puede repetir lo que se buscó.
    onnotice: () => {},
  });
  return { bd: drizzle(cliente, { schema: esquema }), cerrar: () => cliente.end({ timeout: 5 }) };
}
