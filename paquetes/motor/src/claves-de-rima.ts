import type { RangoDeSilabas } from './asignacion-de-tramos';
import { sonidoDeRima } from './comparacion-de-tramos';
import { crearVersoDeRima, silabasEnRango } from './rimas';
import type { Rango } from './tipos';
import { analizarVersoConOrigenes, type OpcionesVerso } from './verso';

/**
 * No admite `perfil`: las claves se calculan siempre con el latino, para que las de
 * una consulta y las de las palabras guardadas no puedan divergir.
 */
export interface OpcionesDeClaves extends Omit<OpcionesVerso, 'perfil'> {
  /**
   * Parte del verso de la que se quieren las claves; por defecto, todo. Se amplía
   * hasta cubrir palabras completas.
   */
  readonly rango?: Rango | undefined;
}

/** Con qué buscar palabras que rimen con el final de un tramo. */
export interface ClavesDeRima {
  /** Última palabra del tramo, normalizada: la que no se debe sugerir. */
  readonly palabra: string;
  /** Sílabas gramaticales del tramo completo. */
  readonly cantidadSilabas: number;
  /** Clave asonante y sonidos desde la última vocal tónica: `A-i:ajil`. */
  readonly claveConsonante: string;
  /** Vocales desde la última tónica, que va en mayúscula: `A-i`. */
  readonly claveAsonante: string;
}

/** Las sílabas del tramo, ampliadas hasta cubrir palabras completas. */
function ampliarAPalabras({ verso, inicio, fin }: RangoDeSilabas): RangoDeSilabas {
  return {
    verso,
    inicio: inicio - (verso.origenes[inicio]?.posicion ?? 0),
    fin: fin + (verso.origenes[fin - 1]?.restantes ?? 0),
  };
}

function describirClaves({ verso, inicio, fin }: RangoDeSilabas, tonica: number): ClavesDeRima {
  const claveAsonante = verso.silabas
    .slice(tonica, fin)
    .map(({ nucleo }, i) => (i === 0 ? nucleo.toUpperCase() : nucleo))
    .join('-');
  return {
    palabra: verso.origenes[fin - 1]?.forma ?? '',
    cantidadSilabas: fin - inicio,
    // Sin las vocales, «area» en inglés (e-ri-a) y «seria» (e-ria) tendrían la misma
    // clave, y no riman porque sus sílabas no coinciden.
    claveConsonante: `${claveAsonante}:${sonidoDeRima(verso, tonica, fin, 'estricta')}`,
    claveAsonante,
  };
}

/**
 * Claves de la rima final de una palabra o de un tramo de un verso, o `null` si no
 * tiene sílabas. Dos tramos comparten `claveConsonante` si sus finales riman en
 * consonante con tolerancia estricta, y `claveAsonante` si riman de cualquier tipo.
 *
 * Con `rango`, `texto` es el verso completo: las palabras vecinas deciden cómo se
 * leen las ambiguas.
 */
export function calcularClavesDeRima(
  texto: string,
  opciones: OpcionesDeClaves = {},
): ClavesDeRima | null {
  const { rango, ...deVerso } = opciones;
  const { metrico, origenes } = analizarVersoConOrigenes(texto, deVerso);
  const verso = crearVersoDeRima(0, metrico.silabas, origenes);
  const tocadas = silabasEnRango(verso, rango ?? { inicio: 0, fin: texto.length });
  if (tocadas === null) return null;

  const tramo = ampliarAPalabras(tocadas);
  const tonica = verso.silabas.slice(0, tramo.fin).findLastIndex(({ tonica }) => tonica);
  if (tonica >= tramo.inicio) return describirClaves(tramo, tonica);
  if (rango === undefined) return null;

  // Solo palabras átonas: aparte de su verso, la última pasa a ser tónica.
  const fragmento = texto.slice(
    verso.silabas[tramo.inicio]?.inicio,
    verso.silabas[tramo.fin - 1]?.fin,
  );
  const { diccionarioIngles, diccionarioUsuario } = deVerso;
  return calcularClavesDeRima(fragmento, { diccionarioIngles, diccionarioUsuario });
}
