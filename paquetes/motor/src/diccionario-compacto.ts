import {
  nucleoDeFonemas,
  type DiccionarioPronunciacion,
  type EntradaPronunciacion,
  type SilabaPronunciada,
} from './diccionarios';

/**
 * Formato compacto de un diccionario de pronunciación.
 *
 * Texto: una línea por palabra, en orden de unidades UTF-16, terminada en `\n`:
 *
 *     freestyle:4'fri5'stail
 *
 * Tras la palabra va la marca de clase y luego sus sílabas; cada una es la
 * cantidad de letras que cubre (en base 36, mayúsculas), un apóstrofo si es
 * tónica y sus fonemas. El núcleo no se guarda: se deduce de los fonemas.
 *
 * Índice: posición en el texto de la primera de cada `LINEAS_POR_BLOQUE` líneas.
 */
export interface DatosDiccionarioCompacto {
  readonly texto: string;
  readonly indice: Uint32Array;
}

export const FORMATO_COMPACTO = {
  lineasPorBloque: 16,
  marcaSoloInglesa: ':',
  marcaAmbigua: '~',
  marcaTonica: "'",
  baseDeLetras: 36,
} as const;

const FIN_DE_PALABRA = /[:~]/g;
const SILABA = /([0-9A-Z])('?)([a-zñ]+)/g;

function leerPalabra(texto: string, inicioLinea: number): string {
  FIN_DE_PALABRA.lastIndex = inicioLinea;
  const fin = FIN_DE_PALABRA.exec(texto)?.index ?? texto.length;
  return texto.slice(inicioLinea, fin);
}

function leerSilabas(codificadas: string): SilabaPronunciada[] {
  return Array.from(codificadas.matchAll(SILABA), ([, letras = '', marca, fonemas = '']) => {
    const nucleo = nucleoDeFonemas(fonemas);
    if (nucleo === null) throw new Error(`Sílaba sin vocal en el diccionario: «${fonemas}»`);
    return {
      fonemas,
      nucleo,
      tonica: marca === FORMATO_COMPACTO.marcaTonica,
      letras: Number.parseInt(letras, FORMATO_COMPACTO.baseDeLetras),
    };
  });
}

function leerEntrada(texto: string, inicioLinea: number, palabra: string): EntradaPronunciacion {
  const posicionMarca = inicioLinea + palabra.length;
  const finLinea = texto.indexOf('\n', posicionMarca);
  return {
    clase: texto[posicionMarca] === FORMATO_COMPACTO.marcaAmbigua ? 'ambigua' : 'soloInglesa',
    silabas: leerSilabas(texto.slice(posicionMarca + 1, finLinea)),
  };
}

/** Posición del último bloque cuya primera palabra no es mayor que la buscada. */
function buscarBloque(datos: DatosDiccionarioCompacto, palabra: string): number | undefined {
  let bajo = 0;
  let alto = datos.indice.length;

  while (bajo < alto) {
    const medio = (bajo + alto) >>> 1;
    if (leerPalabra(datos.texto, datos.indice[medio] ?? 0) <= palabra) bajo = medio + 1;
    else alto = medio;
  }

  return datos.indice[bajo - 1];
}

/**
 * Diccionario que consulta el formato compacto por búsqueda binaria. Crearlo no
 * recorre ni interpreta los datos.
 */
export function crearDiccionarioCompacto(
  datos: DatosDiccionarioCompacto,
): DiccionarioPronunciacion {
  return {
    buscar(palabra) {
      let inicioLinea = buscarBloque(datos, palabra);
      if (inicioLinea === undefined) return undefined;

      for (let linea = 0; linea < FORMATO_COMPACTO.lineasPorBloque; linea += 1) {
        if (inicioLinea >= datos.texto.length) return undefined;
        const encontrada = leerPalabra(datos.texto, inicioLinea);
        if (encontrada === palabra) return leerEntrada(datos.texto, inicioLinea, palabra);
        if (encontrada > palabra) return undefined;
        inicioLinea = datos.texto.indexOf('\n', inicioLinea) + 1;
      }
      return undefined;
    },
  };
}
