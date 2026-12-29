import type { VersoAnalizado } from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import { aspectoDeGrupo, COLORES_DE_GRUPO } from '../src/logica/colores';
import { construirMarcas } from '../src/logica/marcas';
import {
  largoDelNucleo,
  MINIMOS_DE_INTERNAS,
  tramosVisibles,
  VISTA_INICIAL,
  type Vista,
} from '../src/logica/vista';
import { analisisDe, cortar, rangoDe, versosDe } from './ayudas';

describe('aspecto de un grupo', () => {
  it('depende solo de su identificador', () => {
    expect(aspectoDeGrupo(3)).toEqual({ color: 3, linea: 'abajo' });
    expect(aspectoDeGrupo(3)).toEqual(aspectoDeGrupo(3));
  });

  it('al agotar los colores, los repite con otro trazo', () => {
    expect(aspectoDeGrupo(COLORES_DE_GRUPO)).toEqual({ color: COLORES_DE_GRUPO, linea: 'abajo' });
    expect(aspectoDeGrupo(COLORES_DE_GRUPO + 1)).toEqual({ color: 1, linea: 'ambas' });
    expect(aspectoDeGrupo(2 * COLORES_DE_GRUPO + 1)).toEqual({ color: 1, linea: 'arriba' });
    expect(aspectoDeGrupo(3 * COLORES_DE_GRUPO + 1)).toEqual({ color: 1, linea: 'abajo' });
  });
});

function visibles(texto: string, versos: VersoAnalizado[], vista: Partial<Vista>): string[] {
  return versos.flatMap((verso) =>
    tramosVisibles(verso, { ...VISTA_INICIAL, ...vista }).map((tramo) => cortar(texto, tramo)),
  );
}

describe('largo del núcleo', () => {
  it('se mide desde la primera tónica del tramo', () => {
    const texto = 'mi corazón\ntu balcón';
    const [verso] = versosDe(texto);
    const tramo = verso?.tramos[0];
    if (verso === undefined || tramo === undefined) throw new Error('Falta el tramo');
    expect(tramo.cantidadSilabas).toBeGreaterThan(1);
    expect(largoDelNucleo(tramo, verso.silabas)).toBe(1);
  });

  it('no suma las sílabas del verso que quedan fuera del tramo', () => {
    const texto = 'casa negra luna\nmasa prieta gris';
    const [verso] = versosDe(texto);
    const tramo = verso?.tramos[0];
    if (verso === undefined || tramo === undefined) throw new Error('Falta el tramo');
    expect(cortar(texto, tramo)).toBe('casa negra');
    expect(largoDelNucleo(tramo, verso.silabas)).toBe(4);
  });
});

describe('filtros', () => {
  // Finales de 1 sílaba (sol / gol) e internas de 2 (casa / masa) y 4 sílabas.
  const texto = 'casa sol\nmasa gol\nnegra tinta voy\nprieta cinta hoy';
  const versos = versosDe(texto);

  it('todas: muestra las internas desde 2 sílabas y las finales', () => {
    const todas = visibles(texto, versos, {});
    expect(todas).toHaveLength(versos.flatMap(({ tramos }) => tramos).length);
  });

  it('solo multisilábicas: quita los tramos de 1 sílaba y conserva los de 2 o más', () => {
    const letra = 'el tren\nmi bien\ncasa\nmasa';
    const analizados = versosDe(letra);
    const largos = analizados.flatMap(({ tramos }) => tramos.map((t) => t.cantidadSilabas));
    expect(largos).toContain(1);
    expect(largos).toContain(2);
    const esperados = analizados.flatMap(({ tramos }) =>
      tramos.filter((t) => t.cantidadSilabas >= 2).map((t) => cortar(letra, t)),
    );
    expect(visibles(letra, analizados, { filtro: 'multisilabicas' })).toEqual(esperados);
  });

  it('el largo mínimo oculta internas cortas, nunca las finales', () => {
    const letra = 'casa sin luz\nmasa con cruz';
    const analizados = versosDe(letra);
    const dos = visibles(letra, analizados, { minimoInternas: 2 });
    const tres = visibles(letra, analizados, { minimoInternas: 3 });
    expect(dos).toContain('casa');
    expect(tres).not.toContain('casa');
    expect(tres).toEqual(dos.filter((t) => t !== 'casa' && t !== 'masa'));
    expect(tres).toHaveLength(2);
  });

  it('el largo mínimo va de 1 a 4 y arranca en 2', () => {
    expect(MINIMOS_DE_INTERNAS).toEqual([1, 2, 3, 4]);
    expect(VISTA_INICIAL.minimoInternas).toBe(2);
  });

  it('con mínimo 1 se ven también las internas de 1 sílaba', () => {
    const letra = 'mi amor se fue\ntu dolor llegó';
    const analizados = versosDe(letra);
    const [todas] = MINIMOS_DE_INTERNAS;
    const conUna = visibles(letra, analizados, { minimoInternas: todas });
    const ocultas = conUna.filter(
      (tramo) => !visibles(letra, analizados, { minimoInternas: 2 }).includes(tramo),
    );
    expect(ocultas).toHaveLength(2);
    expect(ocultas.every((tramo) => tramo.endsWith('or'))).toBe(true);
    expect(conUna).toHaveLength(analizados.flatMap(({ tramos }) => tramos).length);
  });

  it('el largo mínimo no oculta lo que el usuario marcó a mano', () => {
    const letra = 'pan duro hoy\nluna gris fue';
    const rimasManuales = [[rangoDe(letra, 'pan'), rangoDe(letra, 'gris')]];
    const analizados = versosDe(letra, { rimasManuales });
    expect(visibles(letra, analizados, { minimoInternas: 4 })).toEqual(
      expect.arrayContaining(['pan', 'gris']),
    );
  });
});

describe('marcas del editor', () => {
  it('usan los offsets del motor y el color del grupo', () => {
    const texto = 'casa\nmasa';
    expect(construirMarcas(analisisDe(texto), VISTA_INICIAL)).toEqual([
      {
        inicio: 0,
        fin: 4,
        clase: 'rima rima-linea-abajo rima-exacta',
        estilo: '--color-rima: var(--color-grupo-1)',
      },
      {
        inicio: 5,
        fin: 9,
        clase: 'rima rima-linea-abajo rima-exacta',
        estilo: '--color-rima: var(--color-grupo-1)',
      },
    ]);
  });

  it('distinguen aproximadas y manuales con una clase, no solo con el color', () => {
    const texto = 'casa\nfuego';
    const rimasManuales = [[rangoDe(texto, 'casa'), rangoDe(texto, 'fuego')]];
    const marcas = construirMarcas(analisisDe(texto, { rimasManuales }), VISTA_INICIAL);
    expect(marcas.map(({ clase }) => clase)).toEqual([
      'rima rima-linea-abajo rima-aproximada rima-manual',
      'rima rima-linea-abajo rima-aproximada rima-manual',
    ]);
  });

  it('respetan el filtro y salen en orden, sin pisarse', () => {
    const texto = 'casa sin luz\nmasa con cruz\n\ntodo';
    const analisis = analisisDe(texto);
    const textos = (vista: Vista) =>
      construirMarcas(analisis, vista).map((marca) => cortar(texto, marca));

    const todas = construirMarcas(analisis, VISTA_INICIAL);
    expect(todas).toHaveLength(4);
    todas.slice(1).forEach((marca, i) => {
      expect(marca.inicio).toBeGreaterThanOrEqual(todas[i]?.fin ?? 0);
    });
    expect(textos({ ...VISTA_INICIAL, filtro: 'multisilabicas' })).toEqual(['casa', 'masa']);
  });

  it('sin rimas no hay marcas', () => {
    expect(construirMarcas(analisisDe('casa'), VISTA_INICIAL)).toEqual([]);
  });
});
