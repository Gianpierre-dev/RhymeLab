import { describe, expect, it } from 'vitest';
import { analizarVerso, PERFILES } from '../src/index';
import { metricaDe } from './ayudas';

describe('sílabas gramaticales y métricas', () => {
  it.each([
    // sinalefa simple
    ['tu alma', '3/2'],
    ['la isla', '3/2'],
    ['siempre ágil', '4/3'],
    // la h muda no la impide
    ['la hora', '3/2'],
    // la puntuación no la impide
    ['me, entiendes', '4/3'],
    // varias seguidas
    ['iba a Europa', '6/4'],
    // conjunción y
    ['calla y espera', '6/5'],
    ['tú y yo', '3/2'],
    ['vida y muerte', '5/4'],
    // sin sinalefa: consonante en el borde
    ['el alma', '3/3'],
    ['mente frágil', '4/4'],
    ['caminando solo', '6/6'],
    ['imaginando todo', '7/7'],
    // sin sinalefa: y final de diptongo
    ['muy alto', '3/3'],
    ['hoy es', '2/2'],
    ['voy a ver', '3/3'],
    // sin sinalefa: vocal cerrada inicial que hace de consonante
    ['la hierba', '3/3'],
    ['la huella', '3/3'],
    // verso vacío
    ['', '0/0'],
    ['   ', '0/0'],
  ])('"%s" → %s', (verso, esperado) => {
    expect(metricaDe(verso)).toBe(esperado);
  });

  it('con -ado como -ao una palabra pierde una sílaba', () => {
    expect(metricaDe('cansado', PERFILES.caribeno)).toBe('2/2');
    expect(metricaDe('sábado', PERFILES.caribeno)).toBe('3/3');
  });
});

describe('marca de sinalefa', () => {
  it('se marca en la última sílaba de la palabra que se une a la siguiente', () => {
    const marcas = analizarVerso('tu alma').silabas.map((silaba) => silaba.sinalefaConSiguiente);
    expect(marcas).toEqual([true, false, false]);
  });

  it('con la conjunción y entre vocales se marca solo la unión de la y con lo que sigue', () => {
    const marcas = analizarVerso('calla y espera').silabas.map(
      (silaba) => silaba.sinalefaConSiguiente,
    );
    expect(marcas).toEqual([false, false, true, false, false, false]);
  });
});
