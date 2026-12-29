import { describe, expect, it } from 'vitest';
import type { OpcionesAnalisis } from '../src/index';
import { INGLES, tramosDe } from './ayudas';

type Caso = [letra: string, tramos: string[]];

const CON_INGLES: OpcionesAnalisis = { diccionarioIngles: INGLES };

describe('alguna tónica alineada debe ser de palabras distintas', () => {
  it.each<Caso>([
    ['de la casa\nque la casa', []],
    ['tu casa\nsu casa', []],
    ['mi amor\ntu amor', []],
    ['gran casa verde\ntu casa verde', []],
    [
      'caminando solo\nimaginando solo',
      [
        '0:1 «caminando solo» a-i-a-o-o-o 6 consonante exacta final',
        '1:1 «maginando solo» a-i-a-o-o-o 6 consonante exacta final',
      ],
    ],
    [
      'sentimiento\npensamiento',
      [
        '0:1 «miento» e-o 2 consonante exacta final',
        '1:1 «miento» e-o 2 consonante exacta final',
      ],
    ],
    [
      'de la casa\nque la masa',
      [
        '0:1 «de la casa» e-a-a-a 4 consonante exacta final',
        '1:1 «que la masa» e-a-a-a 4 consonante exacta final',
      ],
    ],
  ])('%j → %j', (letra, esperado) => {
    expect(tramosDe(letra)).toEqual(esperado);
    // La tolerancia flexible tampoco acepta palabras repetidas.
    if (esperado.length === 0) expect(tramosDe(letra, { tolerancia: 'flexible' })).toEqual([]);
  });
});

describe('un tramo termina al final de una palabra acentuada', () => {
  it.each<Caso>([
    ['música\nmúsico', []],
    [
      'música\nlúdica',
      [
        '0:1 «música» u-i-a 3 asonante exacta final',
        '1:1 «lúdica» u-i-a 3 asonante exacta final',
      ],
    ],
    // la palabra de la tónica debe terminar a la vez en los dos versos
    ['camino ya\nbeat golpea', []],
    [
      'camino ya\ndestino cruel',
      ['0:1 «mino» i-o 2 consonante exacta', '1:1 «tino» i-o 2 consonante exacta'],
    ],
    // «de» coincide, pero no es una palabra acentuada
    [
      'la casa de Juan\nla masa de Luis',
      ['0:1 «la casa» a-a-a 3 consonante exacta', '1:1 «la masa» a-a-a 3 consonante exacta'],
    ],
    // no se detiene en ella si más allá hay otra acentuada que también coincide
    [
      'casa de pan\nmasa de sal',
      [
        '0:1 «casa de pan» a-a-e-a 4 asonante exacta final',
        '1:1 «masa de sal» a-a-e-a 4 asonante exacta final',
      ],
    ],
  ])('%j → %j', (letra, esperado) => {
    expect(tramosDe(letra, CON_INGLES)).toEqual(esperado);
  });

  it('no se aplica a las rimas manuales', () => {
    const letra = 'música\nmúsico';
    const rimasManuales = [
      [
        { inicio: 0, fin: 4 },
        { inicio: 7, fin: 11 },
      ],
    ];
    expect(tramosDe(letra, { rimasManuales })).toEqual([
      '0:1 «músi» u-i 2 consonante exacta manual',
      '1:1 «músi» u-i 2 consonante exacta manual',
    ]);
  });
});

describe('una sílaba fuera del final de verso, solo en consonante', () => {
  it.each<Caso>([
    [
      'mi amor cruel\ntanto dolor',
      ['0:1 «mor» o 1 consonante exacta', '1:1 «lor» o 1 consonante exacta final'],
    ],
    ['mi amor cruel\ntu reloj', []],
    [
      'mi amor\ntu reloj',
      ['0:1 «mor» o 1 asonante exacta final', '1:1 «loj» o 1 asonante exacta final'],
    ],
    // La consonante es imprescindible: compartir solo la vocal no basta.
    ['está bien\nmamá ríe', []],
    ['no ves\nyo soy', []],
    [
      'que no\nvas yo',
      ['0:1 «no» o 1 consonante exacta final', '1:1 «yo» o 1 consonante exacta final'],
    ],
    ['está bien\ncapaz ríe', []],
  ])('%j → %j', (letra, esperado) => {
    expect(tramosDe(letra)).toEqual(esperado);
  });

  it.each<Caso>([
    ['siempre voy ya\nmi señor fue', []],
    ['hervir ya\nencendí fue', []],
    [
      'canción ya\nrazón fue',
      ['0:1 «canción» a-o 2 consonante exacta', '1:1 «razón» a-o 2 consonante exacta'],
    ],
    [
      'sentimiento gris\npensamiento azul',
      ['0:1 «miento» e-o 2 consonante exacta', '1:1 «miento» e-o 2 consonante exacta'],
    ],
  ])('las átonas anteriores a la primera tónica no cuentan para el mínimo: %j → %j', (letra, esperado) => {
    expect(tramosDe(letra)).toEqual(esperado);
  });

  it('en flexible, la consonante debe ser común a los dos tramos', () => {
    const flexible: OpcionesAnalisis = { tolerancia: 'flexible' };
    expect(tramosDe('compás va\ngalán fue', flexible)).toEqual([]);
    expect(tramosDe('compás va\natrás fue', flexible)).toEqual([
      '0:1 «pás» a 1 consonante exacta',
      '1:1 «trás» a 1 consonante exacta',
    ]);
  });

  it('en flexible, una «s» final de más no impide compartir la consonante anterior', () => {
    const letra = 'beats ya\nstreet fue';
    expect(tramosDe(letra, CON_INGLES)).toEqual([]);
    expect(tramosDe(letra, { ...CON_INGLES, tolerancia: 'flexible' })).toEqual([
      '0:1 «beats» i 1 consonante exacta',
      '1:1 «street» i 1 consonante exacta',
    ]);
  });

  it('en flexible, el mínimo se mide desde la primera tónica común', () => {
    expect(tramosDe('dos pan ya\nlos va fue', { tolerancia: 'flexible' })).toEqual([]);
  });

  it('a más de 4 versos no rima si uno de los dos no es final', () => {
    const conVersosEnMedio = (medio: string) => `mi amor cruel\n${medio}\ntanto dolor`;
    const opciones: OpcionesAnalisis = { alcanceVersos: 'todo' };
    expect(tramosDe(conVersosEnMedio('pan\nluz\nvid'), opciones)).toHaveLength(2);
    expect(tramosDe(conVersosEnMedio('pan\nluz\nvid\npan'), opciones)).toEqual([]);
  });
});
