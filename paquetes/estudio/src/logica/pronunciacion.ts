import {
  normalizarPalabra,
  nucleoDeFonemas,
  type PalabraPronunciada,
  type SilabaPronunciada,
} from '@rhymelab/motor';
import type { DetalleDePalabra } from './palabra';

/** Lo que se edita en el formulario, con las sílabas separadas por guiones. */
export interface Borrador {
  /** Letras de cada sílaba: `free-style`. */
  readonly escritas: string;
  /** Sonidos de cada sílaba: `fri-stail`. */
  readonly sonidos: string;
  /** Índices de las sílabas tónicas. */
  readonly tonicas: readonly number[];
}

export type ResultadoDePronunciacion =
  | { readonly valida: true; readonly entrada: PalabraPronunciada }
  | { readonly valida: false; readonly error: string };

const SEPARADOR = '-';
/** Alfabeto de fonemas del motor. */
const FONEMAS = /^(?:ch|rr|[abdefgijklmnñoprstuyz])+$/;
const VOCALES_SEPARADAS = /[aeiou][^aeiou]+[aeiou]/;

export function dividirEnSilabas(texto: string): string[] {
  return texto.split(SEPARADOR).map((silaba) => silaba.trim());
}

/** Borrador que reproduce la lectura actual de la palabra. */
export function borradorDe({ silabas }: DetalleDePalabra): Borrador {
  return {
    escritas: silabas.map(({ texto }) => texto).join(SEPARADOR),
    sonidos: silabas.map(({ fonemas }) => fonemas).join(SEPARADOR),
    tonicas: silabas.flatMap(({ tonica }, indice) => (tonica ? [indice] : [])),
  };
}

function errorDeSonido(sonido: string): string | null {
  if (sonido === '') return 'Falta el sonido de una sílaba.';
  if (!FONEMAS.test(sonido)) {
    return `«${sonido}» tiene letras que no son un sonido. Escribe sin tildes y usa k, s, y o ch.`;
  }
  if (nucleoDeFonemas(sonido) === null) return `«${sonido}» necesita una vocal.`;
  if (VOCALES_SEPARADAS.test(sonido)) {
    return `«${sonido}» tiene más de una sílaba. Sepáralas con un guion.`;
  }
  return null;
}

/** Convierte el borrador en una entrada del diccionario del usuario. */
export function leerPronunciacion(palabra: string, borrador: Borrador): ResultadoDePronunciacion {
  const letras = dividirEnSilabas(borrador.escritas).map(normalizarPalabra);
  const sonidos = dividirEnSilabas(borrador.sonidos.toLowerCase());

  if (letras.join('') !== normalizarPalabra(palabra)) {
    return { valida: false, error: `Las sílabas escritas deben formar «${palabra}» completa.` };
  }
  if (letras.length !== sonidos.length) {
    return {
      valida: false,
      error: 'Escribe la misma cantidad de sílabas en los dos campos, separadas con guiones.',
    };
  }
  const error = sonidos.map(errorDeSonido).find((mensaje) => mensaje !== null);
  if (error !== undefined) return { valida: false, error };

  const silabas = sonidos.flatMap((fonemas, indice): SilabaPronunciada[] => {
    const nucleo = nucleoDeFonemas(fonemas);
    if (nucleo === null) return [];
    const tonica = borrador.tonicas.includes(indice);
    return [{ fonemas, nucleo, tonica, letras: letras[indice]?.length ?? 0 }];
  });
  return { valida: true, entrada: { palabra, silabas } };
}

export function quitarPronunciacion(
  entradas: readonly PalabraPronunciada[],
  palabra: string,
): PalabraPronunciada[] {
  const forma = normalizarPalabra(palabra);
  return entradas.filter((entrada) => normalizarPalabra(entrada.palabra) !== forma);
}

/** Agrega una pronunciación; reemplaza la que tuviera la misma palabra. */
export function agregarPronunciacion(
  entradas: readonly PalabraPronunciada[],
  nueva: PalabraPronunciada,
): PalabraPronunciada[] {
  return [...quitarPronunciacion(entradas, nueva.palabra), nueva];
}
