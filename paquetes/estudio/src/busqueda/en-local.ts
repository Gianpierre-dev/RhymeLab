import type { DatosDeLetra, RespuestaDeBusqueda } from '@rhymelab/contratos';
import type { RegistroLocal } from '../almacen/tipos';
import { crearFragmento, palabrasDe } from './coincidencias';

export interface LetraBuscable extends Pick<RegistroLocal<unknown>, 'id' | 'actualizadoEn'> {
  readonly datos: Pick<DatosDeLetra, 'libretaId' | 'titulo' | 'texto'>;
}

/** Los mismos que envía la API por página. */
const POR_PAGINA = 20;

/** Cuántas veces aparecen las palabras buscadas; 0 si falta alguna. */
function puntuar({ datos }: LetraBuscable, buscadas: ReadonlySet<string>): number {
  const halladas = palabrasDe(`${datos.titulo}\n${datos.texto}`).filter((una) => buscadas.has(una));
  return new Set(halladas).size === buscadas.size ? halladas.length : 0;
}

/** Letras que contienen todas las palabras, de la más a la menos relevante. */
export function buscarEnLetras(
  letras: readonly LetraBuscable[],
  consulta: string,
  desde: number,
): RespuestaDeBusqueda {
  const buscadas = new Set(palabrasDe(consulta));
  const halladas = letras
    .map((letra) => ({ letra, puntos: puntuar(letra, buscadas) }))
    .filter(({ puntos }) => puntos > 0)
    .toSorted(
      (una, otra) =>
        otra.puntos - una.puntos ||
        Date.parse(otra.letra.actualizadoEn) - Date.parse(una.letra.actualizadoEn),
    );
  const resultados = halladas.slice(desde, desde + POR_PAGINA).map(({ letra }) => ({
    id: letra.id,
    libretaId: letra.datos.libretaId,
    titulo: letra.datos.titulo,
    actualizadoEn: letra.actualizadoEn,
    fragmento: crearFragmento(letra.datos.texto, consulta),
  }));
  return { resultados, hayMas: halladas.length > desde + POR_PAGINA };
}
