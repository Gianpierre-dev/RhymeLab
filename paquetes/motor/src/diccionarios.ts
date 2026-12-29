import { descomponerEnUnidades } from './letras';
import type { Vocal } from './tipos';

/** Una sílaba tal como la guarda un diccionario de pronunciación. */
export interface SilabaPronunciada {
  /** Sonidos en el alfabeto de fonemas del motor. */
  readonly fonemas: string;
  readonly nucleo: Vocal;
  readonly tonica: boolean;
  /** Cuántas letras de la palabra escrita cubre. */
  readonly letras: number;
}

/**
 * `soloInglesa`: no es una forma del español. `ambigua`: también es una palabra
 * del español, y el verso decide cómo se lee.
 */
export type ClaseDePalabra = 'soloInglesa' | 'ambigua';

export interface EntradaPronunciacion {
  readonly clase: ClaseDePalabra;
  readonly silabas: readonly SilabaPronunciada[];
}

export interface DiccionarioPronunciacion {
  /** Busca una palabra ya normalizada con `normalizarPalabra`. */
  buscar(palabra: string): EntradaPronunciacion | undefined;
}

/** Entrada para un diccionario en memoria. */
export interface PalabraPronunciada {
  readonly palabra: string;
  readonly silabas: readonly SilabaPronunciada[];
  /** Solo influye en un diccionario de inglés. Por defecto, `soloInglesa`. */
  readonly clase?: ClaseDePalabra;
}

const APOSTROFO_TIPOGRAFICO = /’/g;
const VOCAL_ABIERTA = /[aeo]/;
const ULTIMA_VOCAL_CERRADA = /[iu](?=[^iu]*$)/;

function esVocal(letra: string | undefined): letra is Vocal {
  return letra !== undefined && letra.length === 1 && 'aeiou'.includes(letra);
}

/** Forma con la que se consultan los diccionarios: minúsculas y tildes unificadas. */
export function normalizarPalabra(palabra: string): string {
  return descomponerEnUnidades(palabra, 0, palabra.length)
    .map((unidad) => unidad.letra)
    .join('')
    .replace(APOSTROFO_TIPOGRAFICO, "'");
}

/** Vocal núcleo de una sílaba: la abierta o, si no hay, la última cerrada. */
export function nucleoDeFonemas(fonemas: string): Vocal | null {
  const nucleo = (VOCAL_ABIERTA.exec(fonemas) ?? ULTIMA_VOCAL_CERRADA.exec(fonemas))?.[0];
  return esVocal(nucleo) ? nucleo : null;
}

function validar(entrada: PalabraPronunciada, forma: string): void {
  const letras = entrada.silabas.reduce((suma, silaba) => suma + silaba.letras, 0);
  const cantidadesValidas = entrada.silabas.every(
    (silaba) => Number.isInteger(silaba.letras) && silaba.letras >= 0,
  );
  if (!cantidadesValidas || letras !== forma.length) {
    throw new Error(`Las sílabas de «${entrada.palabra}» no cubren exactamente sus letras`);
  }
  if (!entrada.silabas.every((silaba) => silaba.fonemas.includes(silaba.nucleo))) {
    throw new Error(`Una sílaba de «${entrada.palabra}» no contiene su vocal núcleo`);
  }
}

/** Diccionario pequeño, como el que edita el usuario. Rechaza entradas incoherentes. */
export function crearDiccionarioEnMemoria(
  entradas: Iterable<PalabraPronunciada>,
): DiccionarioPronunciacion {
  const porPalabra = new Map<string, EntradaPronunciacion>();

  for (const entrada of entradas) {
    const forma = normalizarPalabra(entrada.palabra);
    validar(entrada, forma);
    porPalabra.set(forma, { clase: entrada.clase ?? 'soloInglesa', silabas: entrada.silabas });
  }

  return { buscar: (palabra) => porPalabra.get(palabra) };
}
