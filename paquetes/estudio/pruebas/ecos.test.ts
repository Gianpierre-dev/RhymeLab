import { describe, expect, it } from 'vitest';
import { leerVista } from '../src/logica/conversion';
import { lineasDeLetra } from '../src/logica/lineas-de-letra';
import { construirMarcas, construirMarcasDeEco } from '../src/logica/marcas';
import { VISTA_INICIAL } from '../src/logica/vista';
import { analisisDe } from './ayudas';

const TEXTO = 'trabajo pesado el atravesar\ntras haber besado';
const SIN_ECOS = { ...VISTA_INICIAL, ecos: false };

describe('marcas de eco', () => {
  it('marca los fragmentos que se hacen eco, con sus consonantes en el título', () => {
    const marcas = construirMarcasDeEco(analisisDe(TEXTO), VISTA_INICIAL);
    expect(marcas.map(({ inicio, fin, titulo }) => [TEXTO.slice(inicio, fin), titulo])).toEqual([
      ['atravesar', 'Eco de consonantes: t-r-b-s-r'],
      ['tras haber', 'Eco de consonantes: t-r-s-b-r'],
    ]);
    expect(new Set(marcas.map(({ clase }) => clase))).toEqual(new Set(['eco eco-punteado']));
  });

  it('alterna el trazo entre ecos seguidos para que no se confundan', () => {
    const texto = `${TEXTO}\ncarretas\ncartas`;
    const clases = construirMarcasDeEco(analisisDe(texto), VISTA_INICIAL).map(({ clase }) => clase);
    expect(clases).toEqual(['eco eco-punteado', 'eco eco-punteado', 'eco eco-rayado', 'eco eco-rayado']);
  });

  it('no marca nada con los ecos apagados, y las rimas quedan igual', () => {
    const analisis = analisisDe(TEXTO);
    expect(construirMarcasDeEco(analisis, SIN_ECOS)).toEqual([]);
    expect(construirMarcas(analisis, SIN_ECOS)).toEqual(construirMarcas(analisis, VISTA_INICIAL));
  });
});

describe('ecos en la letra para leer', () => {
  const analisis = analisisDe(TEXTO);
  const lineas = lineasDeLetra(TEXTO, analisis, VISTA_INICIAL);
  const fragmentos = lineas.flatMap((linea) => linea.fragmentos);

  it('los fragmentos siguen reconstruyendo el texto exacto', () => {
    const textos = lineas.map((linea) => linea.fragmentos.map(({ texto }) => texto).join(''));
    expect(textos).toEqual(TEXTO.split('\n'));
  });

  /** Texto que cubre cada marca, sumando los fragmentos en que quedó cortada. */
  function textosPorMarca(clave: 'marca' | 'eco'): string[] {
    const textos = new Map<object, string>();
    for (const fragmento of fragmentos) {
      const marca = fragmento[clave];
      if (marca !== null) textos.set(marca, (textos.get(marca) ?? '') + fragmento.texto);
    }
    return [...textos.values()];
  }

  it('cada eco cubre su fragmento completo, aunque una rima lo corte', () => {
    expect(textosPorMarca('eco')).toEqual(['atravesar', 'tras haber']);
  });

  it('conserva las rimas tal como se ven sin ecos', () => {
    const rimas = construirMarcas(analisis, VISTA_INICIAL);
    expect(rimas.length).toBeGreaterThan(0);
    expect(textosPorMarca('marca')).toEqual(
      rimas.map(({ inicio, fin }) => TEXTO.slice(inicio, fin)),
    );
  });
});

describe('vista guardada', () => {
  it('los ecos se ven por defecto', () => {
    expect(VISTA_INICIAL.ecos).toBe(true);
  });

  it('una vista guardada antes de que existieran los ecos los muestra', () => {
    expect(leerVista({ filtro: 'todas', minimoInternas: 3 })).toEqual({
      filtro: 'todas',
      minimoInternas: 3,
      ecos: true,
      calcos: true,
    });
  });

  it('conserva los ecos apagados', () => {
    const vista = { filtro: 'todas', minimoInternas: 2, ecos: false, calcos: true };
    expect(leerVista(vista)).toEqual(vista);
  });
});
