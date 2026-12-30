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

/** Aspecto de los grupos que se ven con esta vista. Los ocultos no tienen. */
export function aspectosDeLetra(
  { versos }: AnalisisLetra,
  vista: Vista,
): ReadonlyMap<number, AspectoDeGrupo> {
  return aspectosDeGrupos(tramosVisiblesDeLetra(versos, vista));
}

/** Marcas de toda la letra, en orden y sin solaparse, como los tramos del motor. */
export function construirMarcas({ versos }: AnalisisLetra, vista: Vista): MarcaDeRima[] {
  const visibles = tramosVisiblesDeLetra(versos, vista);
  const aspectos = aspectosDeGrupos(visibles);
  return visibles.flat().flatMap((tramo) => {
    const aspecto = aspectos.get(tramo.idGrupo);
    if (aspecto === undefined) return [];
    return [{ inicio: tramo.inicio, fin: tramo.fin, ...decoracionDe(tramo, aspecto) }];
  });
}
