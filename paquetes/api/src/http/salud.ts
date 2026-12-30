import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import type { BaseDeDatos } from '../bd/conexion';
import type { EntornoDeApp } from './entorno';
import { registrarFallo } from './registro-de-fallos';

/**
 * Lo que consulta la plataforma antes de dar tráfico a una versión nueva: el proceso
 * atiende y la base contesta. No exige sesión ni dice por qué falla.
 */
export function crearRutaDeSalud(bd: BaseDeDatos) {
  const rutas = new Hono<EntornoDeApp>();
  rutas.get('/', async (c) => {
    c.header('cache-control', 'no-store');
    try {
      await bd.execute(sql`select 1`);
      return c.json({ estado: 'ok' });
    } catch (error) {
      registrarFallo(error, 'GET /salud');
      return c.json({ estado: 'sin_base_de_datos' }, 503);
    }
  });
  return rutas;
}
