import type { AnalisisLetra, Rango, TramoRima } from '@rhymelab/motor';
import { aspectosDeGrupos, type AspectoDeGrupo } from './colores';
import { tramosVisiblesDeLetra, type Vista } from './vista';

/** Desde cuántas sílabas una rima se pinta con relleno, además del trazo. */
const SILABAS_DE_RIMA_LARGA = 3;

/** Un tramo resaltado, con los atributos de su decoración en el editor. */
export interface MarcaDeRima extends Rango {
  readonly clase: string;
  readonly estilo: string;
}

/** Clases y estilo de un tramo. Las usan el editor y el detalle de una palabra. */
export function decoracionDe(
  { cantidadSilabas, coincidencia, origen }: TramoRima,
  { color, linea }: AspectoDeGrupo,
): Pick<MarcaDeRima, 'clase' | 'estilo'> {
  const clases = ['rima', `rima-linea-${linea}`, `rima-${coincidencia}`];
  if (cantidadSilabas >= SILABAS_DE_RIMA_LARGA) clases.push('rima-larga');
  if (origen === 'manual') clases.push('rima-manual');
  return { clase: clases.join(' '), estilo: `--color-rima: var(--color-grupo-${color})` };
}

/** Un eco de consonantes resaltado. Puede cubrir, o cortar, una marca de rima. */
export interface MarcaDeEco extends Rango {
  readonly clase: string;
  readonly titulo: string;
}

const TRAZOS_DE_ECO = ['punteado', 'rayado'] as const;

/**
 * Marcas de los ecos de la letra, en orden. El trazo alterna de un eco al siguiente:
 * como un eco solo une fragmentos vecinos, alcanza para no confundir dos seguidos.
 */
export function construirMarcasDeEco({ versos }: AnalisisLetra, vista: Vista): MarcaDeEco[] {
  if (!vista.ecos) return [];
  return versos.flatMap(({ ecos }) =>
    ecos.map(({ idEco, consonantes, inicio, fin }) => ({
      inicio,
      fin,
      clase: `eco eco-${TRAZOS_DE_ECO[(idEco - 1) % TRAZOS_DE_ECO.length] ?? 'punteado'}`,
      titulo: `Eco de consonantes: ${consonantes}`,
    })),
  );
}

/** Un calco de sonido resaltado. Puede cubrir, o cortar, una rima o un eco. */
export type MarcaDeCalco = MarcaDeEco;

const TRAZOS_DE_CALCO = ['simple', 'doble'] as const;

/** Marcas de los calcos de la letra, en orden. El trazo alterna como en los ecos. */
export function construirMarcasDeCalco({ versos }: AnalisisLetra, vista: Vista): MarcaDeCalco[] {
  if (!vista.calcos) return [];
  return versos.flatMap(({ calcos }) =>
    calcos.map(({ idCalco, sonido, inicio, fin }) => ({
      inicio,
      fin,
      clase: `calco calco-${TRAZOS_DE_CALCO[(idCalco - 1) % TRAZOS_DE_CALCO.length] ?? 'simple'}`,
      titulo: `Mismo sonido: ${sonido}`,
    })),
  );
}

/** Aspecto de los grupos que se ven con esta vista. Los ocultos no tienen. */
export function aspectosDeLetra(
  { versos }: AnalisisLetra,
  vista: Vista,
): ReadonlyMap<number, AspectoDeGrupo> {
  return aspectosDeGrupos(tramosVisiblesDeLetra(versos, vista));
}

/**
 * Marcas de toda la letra, en orden y sin solaparse. Hay una por cada parte de un tramo: lo
 * que el tramo solo comparte con algunos de su grupo lleva el color de esa rama.
 */
export function construirMarcas({ versos }: AnalisisLetra, vista: Vista): MarcaDeRima[] {
  const visibles = tramosVisiblesDeLetra(versos, vista);
  const aspectos = aspectosDeGrupos(visibles);
  return visibles.flat().flatMap((tramo) =>
    tramo.partes.flatMap(({ idRama, inicio, fin }) => {
      const aspecto = aspectos.get(idRama);
      return aspecto === undefined ? [] : [{ inicio, fin, ...decoracionDe(tramo, aspecto) }];
    }),
  );
}
