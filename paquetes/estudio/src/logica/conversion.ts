import type { DatosDeAjuste, DatosDeLibreta } from '@rhymelab/contratos';
import type { PalabraPronunciada } from '@rhymelab/motor';
import type { ContenidoDeLetra } from '../almacen/escrituras';
import type { Ajustes } from './ajustes';
import type { Correcciones } from './correcciones';
import { MINIMOS_DE_INTERNAS, VISTA_INICIAL, type Vista } from './vista';

/* Entre lo que usa la app y lo que se guarda, que tiene la forma de `contratos`. */

const ALCANCES_NUMERICOS = ['2', '4', '8', '16'] as const;

export function datosDeAjustes({ perfil, tolerancia, alcance }: Ajustes): DatosDeAjuste {
  return { perfil, tolerancia, alcanceVersos: alcance === 'todo' ? 'todo' : Number(alcance) };
}

/** El contrato admite más alcances de los que se ofrecen: se usa el que lo cubre. */
export function ajustesDeDatos({ perfil, tolerancia, alcanceVersos }: DatosDeAjuste): Ajustes {
  const alcance =
    alcanceVersos === 'todo'
      ? 'todo'
      : (ALCANCES_NUMERICOS.find((opcion) => Number(opcion) >= alcanceVersos) ?? 'todo');
  return { perfil, tolerancia, alcance };
}

export function contenidoDeLetra(
  texto: string,
  { rimas, acentos }: Correcciones,
): ContenidoDeLetra {
  return {
    texto,
    rimasManuales: rimas.map((conjunto) => conjunto.map(({ inicio, fin }) => ({ inicio, fin }))),
    acentosForzados: acentos.map(({ inicio, fin, tonica }) => ({ inicio, fin, tonica })),
  };
}

export function correccionesDe({ rimasManuales, acentosForzados }: ContenidoDeLetra): Correcciones {
  return { rimas: rimasManuales, acentos: acentosForzados };
}

export function datosDePronunciaciones(
  entradas: readonly PalabraPronunciada[],
): DatosDeLibreta['pronunciaciones'] {
  return entradas.map(({ palabra, silabas }) => ({
    palabra,
    silabas: silabas.map(({ fonemas, nucleo, tonica, letras }) => ({
      fonemas,
      nucleo,
      tonica,
      letras,
    })),
  }));
}

export function leerVista(guardada: unknown): Vista {
  if (typeof guardada !== 'object' || guardada === null) return VISTA_INICIAL;
  const { filtro, minimoInternas, ecos, calcos } = guardada as Partial<
    Record<keyof Vista, unknown>
  >;
  const minimo = MINIMOS_DE_INTERNAS.find((opcion) => opcion === minimoInternas);
  if ((filtro !== 'todas' && filtro !== 'multisilabicas') || minimo === undefined) {
    return VISTA_INICIAL;
  }
  // Las vistas guardadas antes de que existieran los ecos y los calcos no traen el dato.
  return {
    filtro,
    minimoInternas: minimo,
    ecos: typeof ecos === 'boolean' ? ecos : VISTA_INICIAL.ecos,
    calcos: typeof calcos === 'boolean' ? calcos : VISTA_INICIAL.calcos,
  };
}
