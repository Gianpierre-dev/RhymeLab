import { DrizzleQueryError } from 'drizzle-orm';
import { cadenaDeCausas, codigoDe } from '../causas';

const LARGO_MAXIMO = 500;
/** Drizzle agrega los parámetros al final del mensaje: ahí van letras, emails y tokens. */
const PARAMETROS = /\bparams:[^]*$/i;
const EMAIL = /[^\s"'<>=(]+@[^\s"'<>)]+/g;
/** Tokens, firmas, resúmenes de contraseñas e identificadores. */
const VALOR_OPACO = /[\w+/=%-]*(?:[a-z]\d|\d[a-z]|[A-Z]\d|\d[A-Z])[\w+/=%-]*/g;
const LARGO_DE_VALOR_OPACO = 20;
const CONTROL = /\p{Cc}+/gu;
/** Los mensajes de esta clase de errores de Postgres repiten el dato que falló. */
const DATO_NO_VALIDO = /^22/;
const LINEA_DE_PILA = /^\s+at .*:\d+:\d+\)?$/;

function sanear(texto: string): string {
  return texto
    .replace(PARAMETROS, '')
    .replace(EMAIL, '[email]')
    .replace(VALOR_OPACO, (valor) => (valor.length < LARGO_DE_VALOR_OPACO ? valor : '[oculto]'))
    .replace(CONTROL, ' ')
    .slice(0, LARGO_MAXIMO);
}

function mensajeDe(error: Error): string {
  // La consulta solo lleva marcadores ($1, $2…): sus valores van aparte.
  if (error instanceof DrizzleQueryError) return `falló la consulta ${error.query}`;
  if (DATO_NO_VALIDO.test(codigoDe(error))) return 'la base de datos no aceptó un valor';
  return sanear(error.message);
}

function describir(error: unknown): string {
  if (!(error instanceof Error)) return `Se lanzó un valor de tipo ${typeof error}`;
  const codigo = codigoDe(error);
  return `${error.constructor.name}${codigo === '' ? '' : ` ${codigo}`}: ${mensajeDe(error)}`;
}

/** Dónde ocurrió, sin la cabecera de la pila, que repite el mensaje. */
function ubicacionDe(error: unknown): string[] {
  if (!(error instanceof Error)) return [];
  return (error.stack ?? '').split('\n').filter((linea) => LINEA_DE_PILA.test(linea));
}

/**
 * Registra un fallo inesperado: la petición, el tipo y el mensaje de cada causa y
 * dónde ocurrió la original. Nunca se pasa el error a `console`, que imprimiría
 * todas sus propiedades, incluidos los parámetros de la consulta.
 */
export function registrarFallo(error: unknown, peticion: string): void {
  const causas = cadenaDeCausas(error);
  const lineas = [`[${sanear(peticion)}]`, ...causas.map(describir), ...ubicacionDe(causas.at(-1))];
  console.error(lineas.join('\n'));
}
