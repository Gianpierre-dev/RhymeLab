import type { AnalisisLetra, Rango } from '@rhymelab/motor';
import {
  construirMarcas,
  construirMarcasDeCalco,
  construirMarcasDeEco,
  type MarcaDeCalco,
  type MarcaDeEco,
  type MarcaDeRima,
} from './marcas';
import { filasDelMargen, type FilaDelMargen } from './margen';
import type { Vista } from './vista';

export interface FragmentoDeLinea {
  readonly texto: string;
  /** `null` si no rima o su rima está oculta. */
  readonly marca: MarcaDeRima | null;
  /** `null` si no forma parte de un eco de consonantes. */
  readonly eco: MarcaDeEco | null;
  /** `null` si no forma parte de un calco de sonido. */
  readonly calco: MarcaDeCalco | null;
}

export interface LineaDeLetra {
  /** `null` en las líneas sin sílabas. */
  readonly fila: FilaDelMargen | null;
  readonly fragmentos: readonly FragmentoDeLinea[];
}

/** Las marcas de cada clase, cada lista en orden y sin solaparse consigo misma. */
interface Capas {
  readonly rimas: readonly MarcaDeRima[];
  readonly ecos: readonly MarcaDeEco[];
  readonly calcos: readonly MarcaDeCalco[];
}

function dentroDe<T extends Rango>(marcas: readonly T[], inicio: number, fin: number): T[] {
  return marcas.filter((marca) => marca.inicio >= inicio && marca.fin <= fin);
}

/**
 * Corta `[inicio, fin)` donde empieza o termina una marca. Las de clases distintas
 * pueden solaparse a medias, así que cada fragmento lleva lo que le toca de cada una.
 */
function fragmentar(
  texto: string,
  inicio: number,
  fin: number,
  { rimas, ecos, calcos }: Capas,
): FragmentoDeLinea[] {
  const marcas: readonly Rango[] = [...rimas, ...ecos, ...calcos];
  const bordes = [inicio, fin, ...marcas.flatMap((marca) => [marca.inicio, marca.fin])];
  const cortes = [...new Set(bordes)].sort((uno, otro) => uno - otro);
  const cubre = (desde: number) => (marca: Rango) => marca.inicio <= desde && desde < marca.fin;

  return cortes.slice(0, -1).map((desde, orden) => ({
    texto: texto.slice(desde, cortes[orden + 1]),
    marca: rimas.find(cubre(desde)) ?? null,
    eco: ecos.find(cubre(desde)) ?? null,
    calco: calcos.find(cubre(desde)) ?? null,
  }));
}

/** La letra lista para leer, con el mismo resaltado y el mismo margen que el editor. */
export function lineasDeLetra(
  texto: string,
  analisis: AnalisisLetra,
  vista: Vista,
): LineaDeLetra[] {
  const rimas = construirMarcas(analisis, vista);
  const ecos = construirMarcasDeEco(analisis, vista);
  const calcos = construirMarcasDeCalco(analisis, vista);
  const filas = filasDelMargen(analisis.versos);
  return analisis.versos.map(({ inicio, fin }, indice) => ({
    fila: filas[indice] ?? null,
    fragmentos: fragmentar(texto, inicio, fin, {
      rimas: dentroDe(rimas, inicio, fin),
      ecos: dentroDe(ecos, inicio, fin),
      calcos: dentroDe(calcos, inicio, fin),
    }),
  }));
}
