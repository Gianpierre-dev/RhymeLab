import { describe, expect, it } from 'vitest';
import { leerVista } from '../src/logica/conversion';
import { lineasDeLetra } from '../src/logica/lineas-de-letra';
import { construirMarcas, construirMarcasDeCalco } from '../src/logica/marcas';
import { VISTA_INICIAL } from '../src/logica/vista';
import { analisisDe } from './ayudas';

const TEXTO = 'en este medio\nse me dio';
const SIN_CALCOS = { ...VISTA_INICIAL, calcos: false };

describe('marcas de calco', () => {
  it('marca los fragmentos que suenan igual, con el sonido en el título', () => {
    const marcas = construirMarcasDeCalco(analisisDe(TEXTO), VISTA_INICIAL);
    expect(
      marcas.map(({ inicio, fin, titulo, clase }) => [TEXTO.slice(inicio, fin), titulo, clase]),
    ).toEqual([
      ['medio', 'Mismo sonido: medio', 'calco calco-simple'],
      ['me dio', 'Mismo sonido: medio', 'calco calco-simple'],
    ]);
  });

  it('alterna el trazo entre calcos seguidos para que no se confundan', () => {
    const texto = `${TEXTO}\nmis ojos\nlos enojos`;
    const clases = construirMarcasDeCalco(analisisDe(texto), VISTA_INICIAL).map(
      ({ clase }) => clase,
    );
    expect(clases).toEqual([
      'calco calco-simple',
      'calco calco-simple',
      'calco calco-doble',
      'calco calco-doble',
    ]);
  });

  it('no marca nada con los calcos apagados, y las rimas quedan igual', () => {
    const analisis = analisisDe(TEXTO);
    expect(construirMarcasDeCalco(analisis, SIN_CALCOS)).toEqual([]);
    expect(construirMarcas(analisis, SIN_CALCOS)).toEqual(construirMarcas(analisis, VISTA_INICIAL));
  });
});

describe('calcos en la letra para leer', () => {
  it('cada calco cubre su fragmento completo y el texto se reconstruye', () => {
    const lineas = lineasDeLetra(TEXTO, analisisDe(TEXTO), VISTA_INICIAL);
    const textos = new Map<object, string>();
    for (const { calco, texto } of lineas.flatMap((linea) => linea.fragmentos)) {
      if (calco !== null) textos.set(calco, (textos.get(calco) ?? '') + texto);
    }
    expect([...textos.values()]).toEqual(['medio', 'me dio']);
    expect(lineas.map((linea) => linea.fragmentos.map(({ texto }) => texto).join(''))).toEqual(
      TEXTO.split('\n'),
    );
  });
});

describe('vista guardada', () => {
  it('los calcos se ven por defecto', () => {
    expect(VISTA_INICIAL.calcos).toBe(true);
  });

  it('una vista guardada antes de que existieran los calcos los muestra', () => {
    expect(leerVista({ filtro: 'todas', minimoInternas: 3, ecos: false })).toEqual({
      filtro: 'todas',
      minimoInternas: 3,
      ecos: false,
      calcos: true,
    });
  });

  it('conserva los calcos apagados', () => {
    const vista = { filtro: 'todas', minimoInternas: 2, ecos: true, calcos: false };
    expect(leerVista(vista)).toEqual(vista);
  });
});
