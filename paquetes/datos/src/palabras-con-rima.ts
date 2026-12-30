import {
  calcularClavesDeRima,
  crearDiccionarioCompacto,
  type DatosDiccionarioCompacto,
  type OpcionesDeClaves,
} from '@rhymelab/motor';
import { expandirConAfijos, tieneGrafiaExtranjera, type ReglasDeAfijos } from './lexico-espanol';

/** Una fila de la tabla `palabra_rima`. */
export interface FilaDeRima {
  readonly palabra: string;
  readonly idioma: 'espanol' | 'ingles';
  readonly silabas: number;
  readonly claveConsonante: string;
  readonly claveAsonante: string;
  /** Estimada: solo sirve para ordenar. Ver `estimarFrecuencia`. */
  readonly frecuencia: number;
}

/** Cuán usual se supone una palabra, de menos a más. */
type Nivel = 1 | 2 | 3;

const CABECERA = 'palabra,idioma,silabas,clave_consonante,clave_asonante,frecuencia\n';
const FIN_DE_LINEA = /\r?\n/;
/** Dos letras o más, en minúsculas: deja fuera nombres propios, abreviaturas y prefijos. */
const PALABRA_ESPANOLA = /^[a-záéíóúüñ]{2,}$/;
const INICIO_DE_LINEA = /^[^:~\n]+/gm;

/** Banderas del diccionario RLA-ES; las demás son pronombres unidos y derivados. */
const NUMERO_Y_GENERO: ReadonlySet<string> = new Set(['S', 'G']);
const CONJUGACION: ReadonlySet<string> = new Set(['R', 'E', 'I', 'X', 'D']);

const SUFIJOS_INGLESES = ['s', 'es', 'ed', 'ing', 'er', 'ers', 'ly', 'y'];
/** Un apellido suele tener solo su plural. */
const FAMILIA_MINIMA = 3;

const PASO_DE_NIVEL = 1_000;
const PASO_DE_DERIVADO = 100;

/** Lo que se sabe de cuán usual es una palabra. */
interface Uso {
  readonly nivel: Nivel;
  /** Cuántos sufijos distintos admite; hoy solo se cuentan en inglés. */
  readonly derivados: number;
}

/**
 * Las fuentes no traen frecuencia de uso, así que se estima: primero el nivel de la
 * palabra; dentro de él, las que tienen más derivados; y después las más cortas, que
 * suelen ser las más usadas.
 */
function estimarFrecuencia(palabra: string, { nivel, derivados }: Uso): number {
  const largo = Math.min(palabra.length, PASO_DE_DERIVADO - 1);
  return nivel * PASO_DE_NIVEL + derivados * PASO_DE_DERIVADO - largo;
}

function crearFila(
  palabra: string,
  idioma: FilaDeRima['idioma'],
  uso: Uso,
  opciones: OpcionesDeClaves,
): FilaDeRima | null {
  const claves = calcularClavesDeRima(palabra, opciones);
  if (claves === null) return null;
  return {
    palabra,
    idioma,
    silabas: claves.cantidadSilabas,
    claveConsonante: claves.claveConsonante,
    claveAsonante: claves.claveAsonante,
    frecuencia: estimarFrecuencia(palabra, uso),
  };
}

/** Entradas con su plural y femenino, después conjugaciones, después lo demás. */
function nivelPorAfijos(banderas: readonly string[]): Nivel {
  if (banderas.every((bandera) => NUMERO_Y_GENERO.has(bandera))) return 3;
  const esFlexion = banderas.every(
    (bandera) => NUMERO_Y_GENERO.has(bandera) || CONJUGACION.has(bandera),
  );
  return esFlexion ? 2 : 1;
}

/**
 * Filas de todas las formas de un diccionario de Hunspell. Omite los extranjerismos
 * crudos (show, rock): se leen en inglés y salen de su diccionario.
 */
export function filasDelEspanol(contenidoDic: string, reglas: ReglasDeAfijos): FilaDeRima[] {
  const niveles = new Map<string, Nivel>();

  // La primera línea del `.dic` es la cantidad de entradas.
  for (const linea of contenidoDic.split(FIN_DE_LINEA).slice(1)) {
    for (const { forma, banderas } of expandirConAfijos(linea.trim(), reglas)) {
      if (!PALABRA_ESPANOLA.test(forma) || tieneGrafiaExtranjera(forma)) continue;
      const nivel = nivelPorAfijos(banderas);
      if (nivel > (niveles.get(forma) ?? 0)) niveles.set(forma, nivel);
    }
  }

  return Array.from(niveles).flatMap(
    ([palabra, nivel]) => crearFila(palabra, 'espanol', { nivel, derivados: 0 }, {}) ?? [],
  );
}

/** Todas las palabras de un diccionario compacto, en orden. */
export function palabrasDelDiccionario({ texto }: DatosDiccionarioCompacto): string[] {
  return Array.from(texto.matchAll(INICIO_DE_LINEA), ([palabra]) => palabra);
}

/** Raíces a las que se agrega un sufijo: `love` → `lov` (loving), `stop` → `stopp`. */
function raicesDe(palabra: string): string[] {
  const ultima = palabra.slice(-1);
  return [palabra, ultima === 'e' ? palabra.slice(0, -1) : palabra + ultima];
}

/**
 * CMU mezcla palabras comunes con miles de apellidos. Las que tienen derivados en
 * el propio diccionario (show: shows, showed, showing) son las más usuales.
 */
function usoPorFamilia(palabra: string, todas: ReadonlySet<string>): Uso {
  if (palabra.includes("'")) return { nivel: 1, derivados: 0 };
  const derivados = SUFIJOS_INGLESES.filter((sufijo) =>
    raicesDe(palabra).some((raiz) => todas.has(raiz + sufijo)),
  ).length;
  if (derivados >= FAMILIA_MINIMA) return { nivel: 3, derivados };
  return { nivel: derivados > 0 ? 2 : 1, derivados };
}

/** Filas del diccionario de inglés, siempre con su lectura inglesa. */
export function filasDelIngles(datos: DatosDiccionarioCompacto): FilaDeRima[] {
  const diccionario = crearDiccionarioCompacto(datos);
  const palabras = palabrasDelDiccionario(datos);
  const todas = new Set(palabras);
  // Como diccionario del usuario gana sobre la lectura en español de las ambiguas.
  const opciones = { diccionarioIngles: diccionario, diccionarioUsuario: diccionario };
  return palabras.flatMap(
    (palabra) => crearFila(palabra, 'ingles', usoPorFamilia(palabra, todas), opciones) ?? [],
  );
}

/** Contenido del archivo que carga la API. Ningún campo necesita comillas. */
export function escribirCsv(filas: readonly FilaDeRima[]): string {
  const lineas = filas.map(
    ({ palabra, idioma, silabas, claveConsonante, claveAsonante, frecuencia }) =>
      `${[palabra, idioma, silabas, claveConsonante, claveAsonante, frecuencia].join(',')}\n`,
  );
  return CABECERA + lineas.join('');
}
