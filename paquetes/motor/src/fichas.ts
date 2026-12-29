import { normalizarPalabra, type DiccionarioPronunciacion } from './diccionarios';

/** Una palabra o un número del verso, con su posición. */
export interface Ficha {
  readonly tipo: 'palabra' | 'numero';
  readonly inicio: number;
  readonly fin: number;
  /** Tal como está escrita en el texto. */
  readonly texto: string;
  /** Normalizada, para consultar diccionarios y listas. */
  readonly forma: string;
}

const PALABRA = /[\p{L}\p{M}]+/gu;
/** Palabras, con sus apóstrofos internos, y secuencias de dígitos. */
const PALABRA_O_NUMERO = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*|[0-9]+/gu;
const EMPIEZA_EN_DIGITO = /^[0-9]/;
const APOSTROFO = /['’]/;

function crearFicha(texto: string, inicio: number): Ficha {
  return {
    tipo: EMPIEZA_EN_DIGITO.test(texto) ? 'numero' : 'palabra',
    inicio,
    fin: inicio + texto.length,
    texto,
    forma: normalizarPalabra(texto),
  };
}

function dividirEnPalabras(texto: string, desplazamiento: number): Ficha[] {
  return Array.from(texto.matchAll(PALABRA), (coincidencia) =>
    crearFicha(coincidencia[0], desplazamiento + coincidencia.index),
  );
}

/**
 * Divide el verso en palabras y números. Una palabra con apóstrofo interno es
 * una sola ficha si está completa en el diccionario de inglés.
 */
export function dividirEnFichas(
  verso: string,
  diccionarioIngles: DiccionarioPronunciacion | undefined,
): Ficha[] {
  return Array.from(verso.matchAll(PALABRA_O_NUMERO)).flatMap((coincidencia) => {
    const ficha = crearFicha(coincidencia[0], coincidencia.index);
    const seParte =
      APOSTROFO.test(ficha.texto) && diccionarioIngles?.buscar(ficha.forma) === undefined;
    return seParte ? dividirEnPalabras(ficha.texto, ficha.inicio) : [ficha];
  });
}
