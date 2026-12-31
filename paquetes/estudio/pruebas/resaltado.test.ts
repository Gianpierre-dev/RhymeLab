import type { TramoRima, VersoAnalizado } from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import { aspectosDeGrupos, COLORES_DE_GRUPO } from '../src/logica/colores';
import { construirMarcas } from '../src/logica/marcas';
import {
  largoDelNucleo,
  MINIMOS_DE_INTERNAS,
  tramosVisiblesDeLetra,
  VISTA_INICIAL,
  type Vista,
} from '../src/logica/vista';
import { analisisDe, cortar, rangoDe, versosDe } from './ayudas';

function tramoDe(idGrupo: number): TramoRima {
  return {
    idGrupo,
    partes: [{ idRama: idGrupo, inicio: 0, fin: 1 }],
    tipo: 'consonante',
    coincidencia: 'exacta',
    origen: 'detectada',
    cantidadSilabas: 2,
    esFinal: true,
    esqueleto: 'a-a',
    inicio: 0,
    fin: 1,
  };
}

describe('aspecto de los grupos', () => {
  it('los primeros grupos toman los colores en orden, con el trazo abajo', () => {
    const aspectos = aspectosDeGrupos([[tramoDe(1)], [tramoDe(1), tramoDe(2)], [tramoDe(2)]]);
    expect(aspectos.get(1)).toEqual({ color: 1, linea: 'abajo' });
    expect(aspectos.get(2)).toEqual({ color: 2, linea: 'abajo' });
    expect(aspectos.size).toBe(2);
  });

  it('un color se repite solo en grupos alejados, sin cambiar el trazo', () => {
    // El grupo g ocupa los versos g y g + 1: siempre hay dos grupos a la vez.
    const GRUPOS = 40;
    const versos = Array.from({ length: GRUPOS + 1 }, (_, verso) =>
      [verso, verso + 1].filter((id) => id >= 1 && id <= GRUPOS).map(tramoDe),
    );
    const aspectos = aspectosDeGrupos(versos);
    const ids = Array.from({ length: GRUPOS }, (_, indice) => indice + 1);
    expect(ids.every((id) => aspectos.get(id)?.linea === 'abajo')).toBe(true);
    const cercanos = ids.flatMap((uno) =>
      ids.filter(
        (otro) =>
          otro > uno &&
          otro - uno < COLORES_DE_GRUPO &&
          aspectos.get(uno)?.color === aspectos.get(otro)?.color,
      ),
    );
    expect(cercanos).toEqual([]);
    expect(new Set(ids.map((id) => aspectos.get(id)?.color)).size).toBe(COLORES_DE_GRUPO);
  });

  it('cuando los grupos abarcan toda la letra, los que comparten versos no comparten color', () => {
    // Doce grupos abren y cierran la letra; otros seis solo aparecen en el medio.
    const extremos = Array.from({ length: COLORES_DE_GRUPO }, (_, indice) => indice + 1);
    const delMedio = Array.from({ length: 6 }, (_, indice) => COLORES_DE_GRUPO + indice + 1);
    const versos = Array.from({ length: 41 }, (_, verso) => {
      if (verso === 0 || verso === 40) return extremos.map(tramoDe);
      return verso === 20 || verso === 21 ? delMedio.map(tramoDe) : [];
    });
    const aspectos = aspectosDeGrupos(versos);
    expect(new Set(delMedio.map((id) => aspectos.get(id)?.color)).size).toBe(delMedio.length);
    expect(delMedio.every((id) => aspectos.get(id)?.linea === 'abajo')).toBe(true);
  });

  it('si coinciden más grupos que colores, el que repite color cambia de trazo', () => {
    const ids = Array.from({ length: COLORES_DE_GRUPO + 1 }, (_, indice) => indice + 1);
    const aspectos = aspectosDeGrupos([ids.map(tramoDe), ids.map(tramoDe)]);
    const distintos = new Set(
      ids.map((id) => `${aspectos.get(id)?.color} ${aspectos.get(id)?.linea}`),
    );
    expect(distintos.size).toBe(ids.length);
    expect(aspectos.get(COLORES_DE_GRUPO + 1)).toEqual({ color: 1, linea: 'ambas' });
  });
});

function visibles(texto: string, versos: VersoAnalizado[], vista: Partial<Vista>): string[] {
  return tramosVisiblesDeLetra(versos, { ...VISTA_INICIAL, ...vista }).flatMap((tramos) =>
    tramos.map((tramo) => cortar(texto, tramo)),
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

  it('el largo mínimo oculta internas cortas, no las finales consonantes', () => {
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

  it('una rima no queda pintada sola cuando su pareja está oculta', () => {
    // «amor» es interna de 1 sílaba y «dolor», final: con mínimo 2 solo quedaría «dolor».
    const letra = 'el amor se fue\nque dolor';
    const analizados = versosDe(letra);
    const [todas] = MINIMOS_DE_INTERNAS;
    const conUna = visibles(letra, analizados, { minimoInternas: todas });
    expect(conUna.filter((tramo) => tramo.endsWith('or'))).toHaveLength(2);
    expect(visibles(letra, analizados, { minimoInternas: 2 })).toEqual([]);
  });

  it('las finales asonantes de 1 sílaba solo se ven con mínimo 1', () => {
    const letra = 'lo que soy\nel corazón';
    const analizados = versosDe(letra);
    const [todas] = MINIMOS_DE_INTERNAS;
    expect(visibles(letra, analizados, { minimoInternas: todas })).toHaveLength(2);
    expect(visibles(letra, analizados, { minimoInternas: 2 })).toEqual([]);
  });

  it('las finales consonantes de 1 sílaba se ven siempre', () => {
    const letra = 'casa sol\nmasa gol';
    const cuatro = visibles(letra, versosDe(letra), { minimoInternas: 4 });
    expect(cuatro.map((tramo) => tramo.slice(-2))).toEqual(['ol', 'ol']);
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

  it('distinguen las rimas de 3 sílabas o más de las de 1 y 2 con una clase', () => {
    const texto = 'caminando solo\nimaginando todo';
    const marcas = construirMarcas(analisisDe(texto), VISTA_INICIAL);
    expect(marcas).toHaveLength(2);
    expect(marcas.every(({ clase }) => clase.split(' ').includes('rima-larga'))).toBe(true);
  });

  it('pintan con otro color lo que un tramo solo comparte con parte de su grupo', () => {
    const texto = 'dame la mano\nespera tras tanto\nfigura de barro\neso que guardo';
    const marcas = construirMarcas(analisisDe(texto, { tolerancia: 'estricta' }), VISTA_INICIAL);
    const colorDe = (fragmento: string) =>
      marcas.find((marca) => cortar(texto, marca) === fragmento)?.estilo;

    expect(marcas.map((marca) => cortar(texto, marca))).toEqual([
      'la mano',
      'tras tanto',
      'de ',
      'barro',
      'que ',
      'guardo',
    ]);
    expect(colorDe('la mano')).toBeDefined();
    expect(colorDe('barro')).toBe(colorDe('la mano'));
    expect(colorDe('guardo')).toBe(colorDe('la mano'));
    expect(colorDe('de ')).toBe(colorDe('que '));
    expect(colorDe('de ')).not.toBe(colorDe('barro'));
    // El relleno depende del largo del tramo entero, no del de cada parte.
    expect(marcas.every(({ clase }) => clase.split(' ').includes('rima-larga'))).toBe(true);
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
