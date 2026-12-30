import {
  analizarVerso,
  type AcentoForzado,
  type Lectura,
  type OpcionesAnalisis,
  type PalabraAnalizada,
  type Rango,
  type TramoRima,
  type VersoAnalizado,
} from '@rhymelab/motor';
import { versoEn } from './esqueleto';
import { seSolapan } from './rangos';

export interface SilabaDePalabra {
  /** Letras que cubre. En un número, el número entero. */
  readonly texto: string;
  readonly fonemas: string;
  readonly tonica: boolean;
}

/** Cómo se leyó una palabra de la letra. Su rango es sobre el texto completo. */
export interface DetalleDePalabra extends Rango {
  readonly texto: string;
  readonly lectura: Lectura;
  readonly silabas: readonly SilabaDePalabra[];
  /** Tramos de rima que la tocan. */
  readonly tramos: readonly TramoRima[];
}

function mover<R extends Rango>(rango: R, distancia: number): R {
  return { ...rango, inicio: rango.inicio + distancia, fin: rango.fin + distancia };
}

/** Los que caen en un verso, contados desde su inicio. */
export function acentosDelVerso(
  acentos: readonly AcentoForzado[],
  verso: VersoAnalizado,
): AcentoForzado[] {
  return acentos
    .filter(({ inicio, fin }) => inicio >= verso.inicio && fin <= verso.fin)
    .map((acento) => mover(acento, -verso.inicio));
}

/** Entre dos palabras pegadas gana la que empieza en la posición. */
function palabraEn(
  palabras: readonly PalabraAnalizada[],
  posicion: number,
): PalabraAnalizada | undefined {
  return (
    palabras.find(({ inicio, fin }) => posicion >= inicio && posicion < fin) ??
    palabras.find(({ fin }) => posicion === fin)
  );
}

/** Detalle de la palabra que está en una posición de la letra, si hay alguna. */
export function detallarPalabra(
  texto: string,
  versos: readonly VersoAnalizado[],
  posicion: number,
  { perfil, diccionarioIngles, diccionarioUsuario, acentosForzados = [] }: OpcionesAnalisis,
): DetalleDePalabra | null {
  const verso = versoEn(versos, posicion);
  if (verso === undefined) return null;

  const contenido = texto.slice(verso.inicio, verso.fin);
  const { palabras } = analizarVerso(contenido, {
    ...(perfil && { perfil }),
    diccionarioIngles,
    diccionarioUsuario,
    acentosForzados: acentosDelVerso(acentosForzados, verso),
  });
  const palabra = palabraEn(palabras, posicion - verso.inicio);
  const primera = palabra?.silabas[0];
  if (palabra === undefined || primera === undefined) return null;

  const rango = mover({ inicio: palabra.inicio, fin: palabra.fin }, verso.inicio);
  return {
    ...rango,
    texto: contenido.slice(palabra.inicio, palabra.fin),
    lectura: primera.lectura,
    silabas: palabra.silabas.map(({ inicio, fin, fonemas, tonica }) => ({
      texto: contenido.slice(inicio, fin),
      fonemas,
      tonica,
    })),
    tramos: verso.tramos.filter((tramo) => seSolapan(tramo, rango)),
  };
}
