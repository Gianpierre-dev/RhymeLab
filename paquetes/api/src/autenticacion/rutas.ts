import { esquemaIngreso, esquemaRegistro, type RespuestaDeSesion } from '@rhymelab/contratos';
import { isAPIError } from 'better-auth/api';
import { Hono, type Context } from 'hono';
import type { Dependencias } from '../aplicacion';
import { cadenaDeCausas, codigoDe } from '../causas';
import type { EntornoDeApp } from '../http/entorno';
import { leerCuerpo, limitarCuerpo } from '../http/entrada';
import { ErrorDeApi } from '../http/errores';
import { conCausa, type Autenticacion } from './better-auth';
import { claveDeIp, ipDelCliente } from './direccion-ip';
import { DispositivosReconocidos } from './dispositivo';
import { ControlDeIntentos, limitesDeIngreso, limitesDeRegistro } from './limite-de-intentos';
import { copiarCookies } from './sesion';

const TAMANO_MAXIMO = 16 * 1024;
const YA_EXISTE = 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL';
const NO_COINCIDE = 'INVALID_EMAIL_OR_PASSWORD';
/** Código de Postgres para una restricción de unicidad. */
const VALOR_DUPLICADO = '23505';

interface UsuarioDeBetterAuth {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

function presentar({ id, name, email }: UsuarioDeBetterAuth): RespuestaDeSesion {
  return { usuario: { id, nombre: name, email } };
}

const tieneCodigo = (error: unknown, codigo: string) =>
  isAPIError(error) && error.body?.code === codigo;

/** También cuando otro registro simultáneo se adelantó y la base rechazó el segundo. */
const esEmailRegistrado = (error: unknown) =>
  tieneCodigo(error, YA_EXISTE) ||
  cadenaDeCausas(error).some((causa) => codigoDe(causa) === VALOR_DUPLICADO);

const sonCredencialesInvalidas = (error: unknown) => tieneCodigo(error, NO_COINCIDE);

/** Traduce el rechazo que se espera de Better Auth; cualquier otro es un fallo real. */
async function traducir<T>(
  tarea: Promise<T>,
  esElEsperado: (error: unknown) => boolean,
  codigo: 'email_registrado' | 'credenciales_invalidas',
): Promise<T> {
  try {
    return await tarea;
  } catch (error) {
    if (esElEsperado(error)) throw new ErrorDeApi(codigo);
    throw error;
  }
}

export function crearRutasDeAcceso(
  { bd, reloj, configuracion }: Dependencias,
  autenticacion: Autenticacion,
) {
  const intentos = new ControlDeIntentos(bd, reloj);
  const dispositivos = new DispositivosReconocidos(configuracion, reloj);
  const { cabeceraIp } = configuracion;

  function ipDe(c: Context<EntornoDeApp>): string {
    const cabecera = cabeceraIp === '' ? undefined : c.req.header(cabeceraIp);
    return claveDeIp(ipDelCliente(cabecera, c.env.ipConexion));
  }

  return new Hono<EntornoDeApp>()
    .post('/registro', limitarCuerpo(TAMANO_MAXIMO), async (c) => {
      const { nombre, email, contrasena } = await leerCuerpo(c, esquemaRegistro);
      await intentos.exigir(limitesDeRegistro(ipDe(c)));

      const { headers, response } = await traducir(
        conCausa(() =>
          autenticacion.api.signUpEmail({
            body: { name: nombre, email, password: contrasena },
            headers: c.req.raw.headers,
            returnHeaders: true,
          }),
        ),
        esEmailRegistrado,
        'email_registrado',
      );
      copiarCookies(headers, c);
      dispositivos.recordar(c, email, null);
      return c.json(presentar(response.user), 201);
    })
    .post('/ingreso', limitarCuerpo(TAMANO_MAXIMO), async (c) => {
      const { email, contrasena } = await leerCuerpo(c, esquemaIngreso);
      const origen = { email, ip: ipDe(c), dispositivo: dispositivos.reconocer(c, email) };
      await intentos.exigir(limitesDeIngreso(origen));

      const { headers, response } = await traducir(
        autenticacion.api.signInEmail({
          body: { email, password: contrasena },
          headers: c.req.raw.headers,
          returnHeaders: true,
        }),
        sonCredencialesInvalidas,
        'credenciales_invalidas',
      );
      await intentos.olvidarFallos(origen);
      copiarCookies(headers, c);
      dispositivos.recordar(c, email, origen.dispositivo);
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
