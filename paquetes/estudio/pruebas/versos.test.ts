import { describe, expect, it } from 'vitest';
import { esqueletoDe, versoEn } from '../src/logica/esqueleto';
import { filasDelMargen } from '../src/logica/margen';
import { versosDe } from './ayudas';

describe('margen', () => {
  it('muestra el número de barra y las sílabas gramaticales y métricas', () => {
    expect(filasDelMargen(versosDe('tu alma\niba a Europa'))).toEqual([
      { barra: 1, conteo: '3 / 2' },
      { barra: 2, conteo: '6 / 4' },
    ]);
  });

  it('una línea sin sílabas no tiene fila ni consume número', () => {
    expect(filasDelMargen(versosDe('casa\n\n...\nmasa'))).toEqual([
      { barra: 1, conteo: '2 / 2' },
      null,
      null,
      { barra: 2, conteo: '2 / 2' },
    ]);
  });
});

describe('esqueleto vocálico', () => {
  it('da la vocal núcleo de cada sílaba y cuáles son tónicas', () => {
    const [verso] = versosDe('siempre ágil');
    expect(verso && esqueletoDe(verso)).toEqual([
      { vocal: 'e', tonica: true },
      { vocal: 'e', tonica: false },
      { vocal: 'a', tonica: true },
      { vocal: 'i', tonica: false },
    ]);
  });

  it('un verso vacío no tiene esqueleto', () => {
    const [verso] = versosDe('');
    expect(verso && esqueletoDe(verso)).toEqual([]);
  });
});

describe('verso en una posición', () => {
  const versos = versosDe('casa\n\nmasa');

  it.each([
    [0, 0],
    [4, 0],
    [5, 1],
    [6, 2],
    [10, 2],
  ])('la posición %i está en la línea %i', (posicion, indice) => {
    expect(versoEn(versos, posicion)?.indice).toBe(indice);
  });

  it('fuera del texto no hay verso', () => {
    expect(versoEn(versos, 11)).toBeUndefined();
  });
});
