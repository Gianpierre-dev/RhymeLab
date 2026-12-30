import { esquemaIngreso, esquemaRegistro, type RespuestaDeSesion } from '@rhymelab/contratos';
import { isAPIError } from 'better-auth/api';
import { Hono, type Context } from 'hono';
import type { Dependencias } from '../aplicacion';
import type { EntornoDeApp } from '../http/entorno';
import { leerCuerpo, limitarCuerpo } from '../http/entrada';
import { ErrorDeApi } from '../http/errores';
import type { Autenticacion } from './better-auth';
import { claveDeIp } from './direccion-ip';
import { ControlDeIntentos, limitesDeIngreso, limitesDeRegistro } from './limite-de-intentos';
import { copiarCookies } from './sesion';

const TAMANO_MAXIMO = 16 * 1024;
const YA_EXISTE = 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL';
const NO_COINCIDE = 'INVALID_EMAIL_OR_PASSWORD';

interface UsuarioDeBetterAuth {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

function presentar({ id, name, email }: UsuarioDeBetterAuth): RespuestaDeSesion {
  return { usuario: { id, nombre: name, email } };
}

/** Traduce el rechazo que se espera de Better Auth; cualquier otro es un fallo real. */
async function traducir<T>(
  tarea: Promise<T>,
  codigoDeBetterAuth: string,
  codigo: 'email_registrado' | 'credenciales_invalidas',
): Promise<T> {
  try {
    return await tarea;
  } catch (error) {
    if (isAPIError(error) && error.body?.code === codigoDeBetterAuth) throw new ErrorDeApi(codigo);
    throw error;
  }
}

export function crearRutasDeAcceso(
  { bd, reloj, configuracion }: Dependencias,
  autenticacion: Autenticacion,
) {
  const intentos = new ControlDeIntentos(bd, reloj);
  const { cabeceraIp } = configuracion;

  function ipDe(c: Context<EntornoDeApp>): string {
    return claveDeIp(cabeceraIp === '' ? c.env.ipConexion : c.req.header(cabeceraIp));
  }

  return new Hono<EntornoDeApp>()
    .post('/registro', limitarCuerpo(TAMANO_MAXIMO), async (c) => {
      const { nombre, email, contrasena } = await leerCuerpo(c, esquemaRegistro);
      await intentos.exigir(limitesDeRegistro(ipDe(c)));

      const { headers, response } = await traducir(
        autenticacion.api.signUpEmail({
          body: { name: nombre, email, password: contrasena },
          headers: c.req.raw.headers,
          returnHeaders: true,
        }),
        YA_EXISTE,
        'email_registrado',
      );
      copiarCookies(headers, c);
      return c.json(presentar(response.user), 201);
    })
    .post('/ingreso', limitarCuerpo(TAMANO_MAXIMO), async (c) => {
      const { email, contrasena } = await leerCuerpo(c, esquemaIngreso);
      const ip = ipDe(c);
      await intentos.exigir(limitesDeIngreso(email, ip));

      const { headers, response } = await traducir(
        autenticacion.api.signInEmail({
          body: { email, password: contrasena },
          headers: c.req.raw.headers,
          returnHeaders: true,
        }),
        NO_COINCIDE,
        'credenciales_invalidas',
      );
      await intentos.olvidarFallos(email, ip);
      copiarCookies(headers, c);
      return c.json(presentar(response.user));
    })
    .post('/salida', async (c) => {
      const { headers } = await autenticacion.api.signOut({
        headers: c.req.raw.headers,
        returnHeaders: true,
      });
      copiarCookies(headers, c);
      return c.body(null, 204);
    })
    .get('/sesion', (c) => c.json({ usuario: c.var.usuario } satisfies RespuestaDeSesion));
}
