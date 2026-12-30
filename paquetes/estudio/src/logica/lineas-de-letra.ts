import type { AnalisisLetra } from '@rhymelab/motor';
import { construirMarcas, type MarcaDeRima } from './marcas';
import { filasDelMargen, type FilaDelMargen } from './margen';
import type { Vista } from './vista';

export interface FragmentoDeLinea {
  readonly texto: string;
  /** `null` si no rima o su rima está oculta. */
  readonly marca: MarcaDeRima | null;
}

export interface LineaDeLetra {
  /** `null` en las líneas sin sílabas. */
  readonly fila: FilaDelMargen | null;
  readonly fragmentos: readonly FragmentoDeLinea[];
}

/** Corta `[inicio, fin)` en fragmentos pintados y sin pintar. Las marcas van en orden. */
function fragmentar(
  texto: string,
  inicio: number,
  fin: number,
  marcas: readonly MarcaDeRima[],
): FragmentoDeLinea[] {
  const fragmentos: FragmentoDeLinea[] = [];
  let desde = inicio;
  for (const marca of marcas) {
    if (marca.inicio > desde) {
      fragmentos.push({ texto: texto.slice(desde, marca.inicio), marca: null });
    }
    fragmentos.push({ texto: texto.slice(marca.inicio, marca.fin), marca });
    desde = marca.fin;
  }
  if (desde < fin) fragmentos.push({ texto: texto.slice(desde, fin), marca: null });
  return fragmentos;
}

/** La letra lista para leer, con el mismo resaltado y el mismo margen que el editor. */
export function lineasDeLetra(
  texto: string,
  analisis: AnalisisLetra,
  vista: Vista,
): LineaDeLetra[] {
  const marcas = construirMarcas(analisis, vista);
  const filas = filasDelMargen(analisis.versos);
  return analisis.versos.map(({ inicio, fin }, indice) => {
    const propias = marcas.filter((marca) => marca.inicio >= inicio && marca.fin <= fin);
    return { fila: filas[indice] ?? null, fragmentos: fragmentar(texto, inicio, fin, propias) };
  });
}
