import { describe, expect, it } from 'vitest';
import type { Rango } from '../src/index';
import { tramosDe } from './ayudas';

/** Rangos de la primera aparición de cada fragmento. */
function rangosDe(letra: string, fragmentos: readonly string[]): Rango[] {
  return fragmentos.map((fragmento) => {
    const inicio = letra.indexOf(fragmento);
    if (inicio < 0) throw new Error(`«${fragmento}» no está en la letra de prueba`);
    return { inicio, fin: inicio + fragmento.length };
  });
}

function conManuales(letra: string, ...conjuntos: string[][]): string[] {
  return tramosDe(letra, { rimasManuales: conjuntos.map((c) => rangosDe(letra, c)) });
}

describe('rimas manuales', () => {
  it('forman un grupo aunque no rimen', () => {
    expect(conManuales('casa\nfuego', ['casa', 'fuego'])).toEqual([
      '0:1 «casa» a-a 2 asonante aproximada final manual',
      '1:1 «fuego» e-o 2 asonante aproximada final manual',
    ]);
  });

  it('se amplían hasta cubrir sílabas completas', () => {
    expect(conManuales('mesa roja\nluna gris', ['es', 'na'])).toEqual([
      '0:1 «mesa» e-a 2 asonante aproximada manual',
      '1:1 «na» a 1 asonante aproximada manual',
    ]);
  });

  it('incluyen todas las sílabas de una sigla deletreada', () => {
    expect(conManuales('mi ADN\nluna', ['ADN', 'luna'])[0]).toBe(
      '0:1 «ADN» a-e-e-e 4 asonante aproximada final manual',
    );
  });

  it('ganan cualquier solapamiento', () => {
    const letra = 'casa negra\nmasa prieta\nluna';
    expect(tramosDe(letra)).toHaveLength(2);
    expect(conManuales(letra, ['sa ne', 'luna'])).toEqual([
      '0:1 «sa ne» a-e 2 asonante aproximada manual',
      '2:1 «luna» u-a 2 asonante aproximada final manual',
    ]);
  });

  it('un tramo detectado que rima con uno manual entra a su grupo', () => {
    expect(conManuales('casa\nfuego\nmasa', ['casa', 'fuego'])).toEqual([
      '0:1 «casa» a-a 2 consonante exacta final manual',
      '1:1 «fuego» e-o 2 asonante aproximada final manual',
      '2:1 «masa» a-a 2 consonante exacta final',
    ]);
  });

  it('su tipo y su coincidencia salen de comparar los tramos', () => {
    // El usuario puede marcar las mismas palabras, que solas no rimarían.
    expect(conManuales('casa roja\ncasa azul', ['casa'])).toEqual([]);
    const repetida = [
      { inicio: 0, fin: 4 },
      { inicio: 10, fin: 14 },
    ];
    expect(tramosDe('casa roja\ncasa azul', { rimasManuales: [repetida] })).toEqual([
      '0:1 «casa» a-a 2 consonante exacta manual',
      '1:1 «casa» a-a 2 consonante exacta manual',
    ]);
    // Con distinta cantidad de sílabas, solo el corto coincide en todo su largo.
    expect(conManuales('mi casa\nmasa', ['mi casa', 'masa'])).toEqual([
      '0:1 «mi casa» i-a-a 3 consonante aproximada final manual',
      '1:1 «masa» a-a 2 consonante exacta final manual',
    ]);
  });

  it('un rango que abarca varios versos marca un tramo en cada uno', () => {
    expect(conManuales('casa\r\nfuego\r\nluna', ['casa\r\nfuego', 'luna'])).toEqual([
      '0:1 «casa» a-a 2 asonante aproximada final manual',
      '1:1 «fuego» e-o 2 asonante aproximada final manual',
      '2:1 «luna» u-a 2 asonante aproximada final manual',
    ]);
  });

  it('dos conjuntos que comparten un tramo son un solo grupo', () => {
    expect(conManuales('casa\nfuego\nluna', ['casa', 'fuego'], ['fuego', 'luna'])).toEqual([
      '0:1 «casa» a-a 2 asonante aproximada final manual',
      '1:1 «fuego» e-o 2 asonante aproximada final manual',
      '2:1 «luna» u-a 2 asonante aproximada final manual',
    ]);
  });

  it('dos conjuntos separados son grupos distintos', () => {
    const letra = 'casa\nfuego\nluna\ngris';
    expect(conManuales(letra, ['fuego', 'gris'], ['casa', 'luna'])).toEqual([
      '0:1 «casa» a-a 2 asonante aproximada final manual',
      '1:2 «fuego» e-o 2 asonante aproximada final manual',
      '2:1 «luna» u-a 2 asonante aproximada final manual',
      '3:2 «gris» i 1 asonante aproximada final manual',
    ]);
  });

  it('si dos rangos comparten sílabas, vale el que se marcó primero', () => {
    expect(conManuales('casa negra\nluna\ngris', ['casa', 'luna'], ['sa ne', 'gris'])).toEqual([
      '0:1 «casa» a-a 2 asonante aproximada manual',
      '1:1 «luna» u-a 2 asonante aproximada final manual',
    ]);
  });

  it.each<[motivo: string, Rango[]]>([
    ['un solo rango', [{ inicio: 0, fin: 4 }]],
    [
      'el mismo tramo dos veces',
      [
        { inicio: 0, fin: 4 },
        { inicio: 1, fin: 3 },
      ],
    ],
    [
      'rangos sin sílabas o fuera del texto',
      [
        { inicio: 0, fin: 4 },
        { inicio: 4, fin: 5 },
        { inicio: 90, fin: 99 },
      ],
    ],
  ])('un conjunto sin dos tramos no forma grupo: %s', (_motivo, rangos) => {
    const letra = 'casa\nfuego';
    expect(conManuales(letra, ['casa', 'fuego'])).toHaveLength(2);
    expect(tramosDe(letra, { rimasManuales: [rangos] })).toEqual([]);
  });
});
