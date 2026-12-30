import { esquemaError, type CodigoDeError, type DetalleDeError } from '@rhymelab/contratos';
import { validarCon } from '../almacen/validacion';

/** El servidor no contestó: sin red, caído o demasiado lento. */
export class FallaDeConexion extends Error {
  override readonly name = 'FallaDeConexion';
}

/** El servidor contestó con un error. */
export class ErrorDeApi extends Error {
  override readonly name = 'ErrorDeApi';

  constructor(
    readonly estado: number,
    readonly codigo: CodigoDeError,
    mensaje: string,
    readonly detalles: readonly DetalleDeError[] = [],
    /** Segundos que pidió esperar, si lo dijo. */
    readonly esperaSegundos: number | null = null,
  ) {
    super(mensaje);
  }
}

export interface Peticion {
  readonly metodo?: 'GET' | 'POST';
  readonly cuerpo?: unknown;
  readonly senal?: AbortSignal | undefined;
  readonly buscar?: typeof fetch;
}

/** Milisegundos antes de dar por perdida una petición. */
const TIEMPO_MAXIMO = 20_000;

const comoError = validarCon(esquemaError);

function errorDe(respuesta: Response, cuerpo: unknown): ErrorDeApi {
  const espera = Number.parseInt(respuesta.headers.get('retry-after') ?? '', 10);
  const esperaSegundos = Number.isNaN(espera) ? null : espera;
  const leido = comoError(cuerpo);
  if (!leido.valido) {
    const mensaje = 'El servidor tuvo un problema. Vuelve a intentarlo en unos minutos.';
    return new ErrorDeApi(respuesta.status, 'error_interno', mensaje, [], esperaSegundos);
  }
  const { codigo, mensaje, detalles } = leido.datos.error;
  return new ErrorDeApi(respuesta.status, codigo, mensaje, detalles, esperaSegundos);
}

/** El cuerpo, o `undefined` si no es JSON. */
function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return undefined;
  }
}

/** Petición a la API, en el mismo origen: la sesión viaja en su cookie. */
export async function pedir(
  ruta: string,
  { metodo = 'GET', cuerpo, senal, buscar = fetch }: Peticion = {},
): Promise<unknown> {
  const limite = AbortSignal.timeout(TIEMPO_MAXIMO);
  let respuesta: Response;
  let texto: string;
  try {
    respuesta = await buscar(ruta, {
      method: metodo,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: senal === undefined ? limite : AbortSignal.any([senal, limite]),
      ...(cuerpo !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(cuerpo),
      }),
    });
    texto = await respuesta.text();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new FallaDeConexion('No se pudo hablar con el servidor.', { cause: error });
  }

  const contenido = leerJson(texto);
  if (!respuesta.ok) throw errorDe(respuesta, contenido);
  if (texto === '') return null;
  if (contenido === undefined) throw errorDe(respuesta, contenido);
  return contenido;
}
