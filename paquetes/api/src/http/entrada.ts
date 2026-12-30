import { esquemaIdentificador } from '@rhymelab/contratos';
import type { Context, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import * as v from 'valibot';
import { ErrorDeApi } from './errores';

const DETALLES_MAXIMOS = 20;
const ES_JSON = /^application\/json\s*(?:;|$)/i;

export function limitarCuerpo(bytes: number): MiddlewareHandler {
  return bodyLimit({
    maxSize: bytes,
    onError: () => {
      throw new ErrorDeApi('cuerpo_demasiado_grande');
    },
  });
}

/** Valida contra un esquema compartido. El error nunca repite el valor recibido. */
export function validar<TEsquema extends v.GenericSchema>(
  esquema: TEsquema,
  valor: unknown,
): v.InferOutput<TEsquema> {
  const lectura = v.safeParse(esquema, valor, { message: 'El valor no es válido.' });
  if (lectura.success) return lectura.output;

  throw new ErrorDeApi('datos_invalidos', {
    detalles: lectura.issues.slice(0, DETALLES_MAXIMOS).map((problema) => ({
      campo: v.getDotPath(problema) ?? '',
      mensaje: problema.message,
    })),
  });
}

/** Un identificador mal formado en la ruta equivale a uno que no existe. */
export function exigirIdDeRuta(valor: string): string {
  const lectura = v.safeParse(esquemaIdentificador, valor);
  if (!lectura.success) throw new ErrorDeApi('no_encontrado');
  return lectura.output;
}

/** Mayor valor de una columna `integer`: por encima, la base daría un error. */
const ENTERO_MAXIMO = 2_147_483_647;

export function exigirEnteroDeRuta(valor: string): number {
  const entero = /^\d{1,10}$/.test(valor) ? Number(valor) : Infinity;
  if (entero > ENTERO_MAXIMO) throw new ErrorDeApi('no_encontrado');
  return entero;
}

export async function leerCuerpo<TEsquema extends v.GenericSchema>(
  c: Context,
  esquema: TEsquema,
): Promise<v.InferOutput<TEsquema>> {
  if (!ES_JSON.test(c.req.header('content-type') ?? '')) {
    throw new ErrorDeApi('tipo_de_contenido_invalido');
  }
  let cuerpo: unknown;
  try {
    cuerpo = await c.req.json();
  } catch {
    throw new ErrorDeApi('json_invalido');
  }
  return validar(esquema, cuerpo);
}
