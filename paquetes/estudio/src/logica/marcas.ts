import type { AnalisisLetra, Rango, TramoRima } from '@rhymelab/motor';
import { aspectoDeGrupo } from './colores';
import { tramosVisibles, type Vista } from './vista';

/** Un tramo resaltado, con los atributos de su decoración en el editor. */
export interface MarcaDeRima extends Rango {
  readonly clase: string;
  readonly estilo: string;
}

function marcaDe({ inicio, fin, idGrupo, coincidencia, origen }: TramoRima): MarcaDeRima {
  const { color, linea } = aspectoDeGrupo(idGrupo);
  const clases = ['rima', `rima-linea-${linea}`, `rima-${coincidencia}`];
  if (origen === 'manual') clases.push('rima-manual');
  return {
    inicio,
    fin,
    clase: clases.join(' '),
    estilo: `--color-rima: var(--color-grupo-${color})`,
  };
}

/** Marcas de toda la letra, en orden y sin solaparse, como los tramos del motor. */
export function construirMarcas({ versos }: AnalisisLetra, vista: Vista): MarcaDeRima[] {
  return versos.flatMap((verso) => tramosVisibles(verso, vista).map(marcaDe));
}
