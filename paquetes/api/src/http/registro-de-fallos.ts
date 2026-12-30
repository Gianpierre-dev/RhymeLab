import { DrizzleQueryError } from 'drizzle-orm';
import { cadenaDeCausas, codigoDe } from '../causas';

const LARGO_MAXIMO = 500;
/** Lo que se llega a analizar: acota el costo de sanear, venga lo que venga. */
const LARGO_ANALIZADO = 2_000;
/** Drizzle agrega los parámetros al final del mensaje: ahí van letras, emails y tokens. */
const PARAMETROS = /\bparams:[^]*$/i;
/** Un email tiene como máximo 254 caracteres; en una ruta la arroba llega como `%40`. */
const EMAIL = /[^\s"'<>=(]{1,254}(?:@|%40)[^\s"'<>)]+/gi;
/**
 * Tokens, firmas, resúmenes de contraseñas e identificadores: mezclan letras y
 * dígitos, o mayúsculas y minúsculas. Una ruta o una frase en minúsculas se conserva.
 */
const VALOR_OPACO = /[\w+/=%-]{20,}/g;
const MEZCLA = /[a-zA-Z][^]*\d|\d[^]*[a-zA-Z]|[a-z][^]*[A-Z]|[A-Z][^]*[a-z]/;
/** Comienzo legible de una ruta, como `/api/sincronizacion/letras/`. */
const INICIO_DE_RUTA = /^(?:\/[a-z-]+)+\//;
const CONTROL = /\p{Cc}+/gu;
/** Los mensajes de esta clase de errores de Postgres repiten el dato que falló. */
const DATO_NO_VALIDO = /^22/;
const LINEA_DE_PILA = /^\s+at .*:\d+:\d+\)?$/;

/** Corta en un espacio: un secreto partido por la mitad ya no se reconocería como tal. */
function acortar(texto: string): string {
  if (texto.length <= LARGO_ANALIZADO) return texto;
  const inicio = texto.slice(0, LARGO_ANALIZADO);
  return `${inicio.slice(0, Math.max(0, inicio.search(/\s\S*$/)))} …`;
}

function ocultar(valor: string): string {
  if (!MEZCLA.test(valor)) return valor;
  return `${INICIO_DE_RUTA.exec(valor)?.[0] ?? ''}[oculto]`;
}

function sanear(texto: string): string {
  return acortar(texto)
    .replace(PARAMETROS, '')
    .replace(EMAIL, '[email]')
    .replace(VALOR_OPACO, ocultar)
    .replace(CONTROL, ' ')
    .slice(0, LARGO_MAXIMO);
}

function mensajeDe(error: Error): string {
  // La consulta solo lleva marcadores ($1, $2…): sus valores van aparte.
  if (error instanceof DrizzleQueryError) {
    return `falló la consulta ${error.query.slice(0, LARGO_ANALIZADO)}`;
  }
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
  const { message, stack = '' } = error;
  const inicio = stack.indexOf(message);
  return stack
    .slice(inicio === -1 ? 0 : inicio + message.length)
    .split('\n')
    .filter((linea) => linea.length <= LARGO_MAXIMO && LINEA_DE_PILA.test(linea));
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
