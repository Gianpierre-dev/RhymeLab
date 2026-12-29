import { describe, expect, it } from 'vitest';
import { crearLoop, crearRejilla, posicionEnLoop, regionDeLoop, tiempoDePulso } from '../src/index';

const rejillaDe120 = () =>
  crearRejilla({ bpm: 120, compas: { pulsos: 4, figura: 4 }, primerTiempo: 1 });

describe('región del loop', () => {
  it.each([
    [0, 4, 1, 9],
    [2, 1, 5, 7],
    [0, 7, 1, 15],
    [-1, 1, -1, 1],
  ])('desde el compás %d, %d compases: de %d s a %d s', (compasInicial, compases, inicio, fin) => {
    const region = regionDeLoop(rejillaDe120(), crearLoop({ compasInicial, compases }));
    expect(region).toEqual({ inicio, fin, duracion: fin - inicio });
  });

  it('en 5/4 mide cinco pulsos por compás', () => {
    const rejilla = crearRejilla({ bpm: 60, compas: { pulsos: 5, figura: 4 } });
    expect(regionDeLoop(rejilla, crearLoop({ compasInicial: 1, compases: 2 }))).toEqual({
      inicio: 5,
      fin: 15,
      duracion: 10,
    });
  });
});

describe('posición dentro del loop', () => {
  it.each([
    // dentro de la primera pasada
    [5, 5, 0],
    [6.9, 6.9, 0],
    // el final ya es el inicio de la vuelta siguiente
    [7, 5, 1],
    [8.5, 6.5, 1],
    [9, 5, 2],
    [205.25, 5.25, 100],
    // antes de la región se llega de forma lineal
    [4.9, 4.9, 0],
    [-3, -3, 0],
  ])('en un loop de un compás, %d s equivale a %d s tras %d vueltas', (tiempo, equivalente, vueltas) => {
    const loop = crearLoop({ compasInicial: 2, compases: 1 });
    const posicion = posicionEnLoop(rejillaDe120(), loop, tiempo);
    expect(posicion.tiempo).toBeCloseTo(equivalente, 9);
    expect(posicion.vueltas).toBe(vueltas);
  });

  it('un pulso posterior equivale exactamente a su pulso de la región, sin error acumulado', () => {
    const rejilla = crearRejilla({ bpm: 93.7, compas: { pulsos: 7, figura: 8 }, primerTiempo: 0.21 });
    const loop = crearLoop({ compasInicial: 1, compases: 3 });
    for (let vuelta = 0; vuelta < 5000; vuelta += 97) {
      const posicion = posicionEnLoop(rejilla, loop, tiempoDePulso(rejilla, 7 + 21 * vuelta + 5));
      expect(posicion).toEqual({ tiempo: tiempoDePulso(rejilla, 12), vueltas: vuelta });
    }
  });
});

describe('entradas inválidas', () => {
  it.each([0, -1, 1.5, NaN])('rechaza un loop de %d compases', (compases) => {
    expect(() => crearLoop({ compasInicial: 0, compases })).toThrow(/loop/);
  });

  it('rechaza un compás inicial que no es entero', () => {
    expect(() => crearLoop({ compasInicial: 0.5, compases: 4 })).toThrow(/compás inicial/);
  });
});
