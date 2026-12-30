import type {
  IdiomaDeRima,
  ParametrosDeRimas,
  SugerenciaDeRima,
  TipoDeRima,
} from '@rhymelab/contratos';
import {
  calcularClavesDeRima,
  type ClavesDeRima,
  type OpcionesAnalisis,
  type Rango,
  type VersoAnalizado,
} from '@rhymelab/motor';
import { versoEn } from './esqueleto';
import { acentosDelVerso } from './palabra';

const SUGERENCIAS_PEDIDAS = 60;

export interface FiltrosDeRima {
  readonly tipo: TipoDeRima;
  readonly idioma: IdiomaDeRima | 'todos';
  /** `null`: cualquier cantidad. */
  readonly silabas: number | null;
}

export interface LugarDeInsercion {
  readonly texto: string;
  /** Vacía si solo hay cursor. */
  readonly seleccion: Rango;
  /** Palabra que toca el cursor. */
  readonly palabra: Rango | null;
  /** Palabra para la que se buscaron rimas, normalizada. */
  readonly consultada: string;
}

export interface Reemplazo extends Rango {
  readonly texto: string;
}

export interface GruposDeSugerencias {
  readonly consonantes: SugerenciaDeRima[];
  readonly asonantes: SugerenciaDeRima[];
}

/** Quita los espacios de los bordes. */
function ajustar(texto: string, { inicio, fin }: Rango): Rango {
  const tramo = texto.slice(inicio, fin);
  const sinInicio = tramo.trimStart();
  const desde = inicio + tramo.length - sinInicio.length;
  return { inicio: desde, fin: desde + sinInicio.trimEnd().length };
}

/** De qué parte de la letra se buscan rimas. En varios versos vale el último, donde cae la rima. */
export function tramoPorConsultar(
  texto: string,
  versos: readonly VersoAnalizado[],
  seleccion: Rango,
  palabra: Rango | null,
): Rango | null {
  if (seleccion.inicio === seleccion.fin) {
    return palabra && { inicio: palabra.inicio, fin: palabra.fin };
  }
  for (const verso of versos.toReversed()) {
    const inicio = Math.max(verso.inicio, seleccion.inicio);
    const fin = Math.min(verso.fin, seleccion.fin);
    if (inicio < fin && /[\p{L}\p{N}]/u.test(texto.slice(inicio, fin))) {
      return ajustar(texto, { inicio, fin });
    }
  }
  return null;
}

/** El motor necesita el verso entero: el idioma y el acento de una palabra dependen de él. */
export function clavesDelTramo(
  texto: string,
  versos: readonly VersoAnalizado[],
  tramo: Rango,
  { diccionarioIngles, diccionarioUsuario, acentosForzados = [] }: OpcionesAnalisis,
): ClavesDeRima | null {
  const verso = versoEn(versos, tramo.inicio);
  if (verso === undefined) return null;
  return calcularClavesDeRima(texto.slice(verso.inicio, verso.fin), {
    rango: { inicio: tramo.inicio - verso.inicio, fin: tramo.fin - verso.inicio },
    diccionarioIngles,
    diccionarioUsuario,
    acentosForzados: acentosDelVerso(acentosForzados, verso),
  });
}

export function parametrosDeRimas(
  { palabra, claveConsonante, claveAsonante }: ClavesDeRima,
  { tipo, idioma, silabas }: FiltrosDeRima,
): ParametrosDeRimas {
  return {
    clave: tipo === 'consonante' ? claveConsonante : claveAsonante,
    tipo,
    ...(idioma !== 'todos' && { idioma }),
    ...(silabas !== null && { silabas: String(silabas) }),
    excluir: palabra,
    limite: String(SUGERENCIAS_PEDIDAS),
  };
}

export function agruparSugerencias(
  sugerencias: readonly SugerenciaDeRima[],
  claveConsonante: string,
): GruposDeSugerencias {
  const esConsonante = (sugerencia: SugerenciaDeRima) =>
    sugerencia.claveConsonante === claveConsonante;
  return {
    consonantes: sugerencias.filter(esConsonante),
    asonantes: sugerencias.filter((sugerencia) => !esConsonante(sugerencia)),
  };
}

/** Pone la mayúscula inicial si la tenía lo que reemplaza. */
function conSuMayuscula(sugerencia: string, reemplazado: string): string {
  if (!/^\p{Lu}/u.test(reemplazado)) return sugerencia;
  const [primera = '', ...resto] = sugerencia;
  return primera.toUpperCase() + resto.join('');
}

/** Qué cambia en el texto al elegir una sugerencia. Nunca parte una palabra. */
export function insercionDe(
  { texto, seleccion, palabra, consultada }: LugarDeInsercion,
  sugerencia: string,
): Reemplazo {
  const reemplazar = (rango: Rango) => ({
    ...rango,
    texto: conSuMayuscula(sugerencia, texto.slice(rango.inicio, rango.fin)),
  });
  if (seleccion.inicio !== seleccion.fin) return reemplazar(ajustar(texto, seleccion));

  if (palabra !== null) {
    const { inicio, fin } = palabra;
    const escrita = texto.slice(inicio, fin).normalize('NFC').toLowerCase();
    if (escrita === consultada) return reemplazar({ inicio, fin });
  }
  const posicion = palabra?.fin ?? seleccion.inicio;
  const antes = /[^\s([¿¡«"]$/u.test(texto.slice(0, posicion)) ? ' ' : '';
  const despues = /^[\p{L}\p{N}]/u.test(texto.slice(posicion)) ? ' ' : '';
  return { inicio: posicion, fin: posicion, texto: antes + sugerencia + despues };
}
