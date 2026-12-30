import type { Context, MiddlewareHandler } from 'hono';
import { AccesoDeUsuario } from '../bd/acceso-de-usuario';
import type { BaseDeDatos } from '../bd/conexion';
import type { EntornoDeApp } from '../http/entorno';
import { ErrorDeApi } from '../http/errores';
import type { Autenticacion } from './better-auth';

/** Lo único que la API atiende sin sesión. Todo lo demás la exige, exista o no la ruta. */
const RUTAS_PUBLICAS: ReadonlySet<string> = new Set([
  'POST /api/registro',
  'POST /api/ingreso',
  'GET /api/letra-compartida',
]);

export function copiarCookies(origen: Headers, c: Context): void {
  for (const cookie of origen.getSetCookie()) c.header('set-cookie', cookie, { append: true });
}

export function exigirSesion(
  bd: BaseDeDatos,
  autenticacion: Autenticacion,
): MiddlewareHandler<EntornoDeApp> {
  return async (c, next) => {
    if (RUTAS_PUBLICAS.has(`${c.req.method} ${c.req.path}`)) return next();

    const { headers, response: actual } = await autenticacion.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    if (actual === null) throw new ErrorDeApi('sin_sesion');

    const { id, name, email } = actual.user;
    c.set('usuario', { id, nombre: name, email });
    c.set('acceso', new AccesoDeUsuario(bd, id));
    // La librería renueva el vencimiento de la cookie de vez en cuando.
    copiarCookies(headers, c);
    return next();
  };
}
