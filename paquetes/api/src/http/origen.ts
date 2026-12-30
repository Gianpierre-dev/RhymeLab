import type { MiddlewareHandler } from 'hono';
import { ErrorDeApi } from './errores';

const METODOS_DE_LECTURA: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Protección CSRF: los navegadores envían `Origin` en toda petición que no es de
 * lectura, y una página ajena no puede falsearla.
 */
export function exigirOrigen(origenApp: string): MiddlewareHandler {
  return async (c, next) => {
    const esLectura = METODOS_DE_LECTURA.has(c.req.method);
    if (!esLectura && c.req.header('origin') !== origenApp) {
      throw new ErrorDeApi('origen_no_permitido');
    }
    return next();
  };
}
