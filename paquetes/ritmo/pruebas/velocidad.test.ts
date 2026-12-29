import { describe, expect, it } from 'vitest';
import {
  aTiempoDePista,
  aTiempoDeReproduccion,
  bpmEfectivo,
  dobleDeBpm,
  mitadDeBpm,
} from '../src/index';

describe('velocidad', () => {
  it.each([
    [1, 10, 10],
    [2, 10, 5],
    [0.5, 10, 20],
    [1.25, 10, 8],
    [0.8, 0, 0],
  ])('a velocidad %d, %d s de pista duran %d s', (velocidad, pista, reproduccion) => {
    expect(aTiempoDeReproduccion(pista, velocidad)).toBeCloseTo(reproduccion, 12);
    expect(aTiempoDePista(reproduccion, velocidad)).toBeCloseTo(pista, 12);
  });

  it.each([
    [90, 1, 90],
    [90, 1.1, 99],
    [140, 0.5, 70],
  ])('%d BPM a velocidad %d suenan a %d BPM', (bpm, velocidad, efectivo) => {
    expect(bpmEfectivo(bpm, velocidad)).toBeCloseTo(efectivo, 12);
  });

  it('acepta los extremos del rango y rechaza lo que queda fuera', () => {
    expect(aTiempoDePista(1, 0.25)).toBe(0.25);
    expect(aTiempoDePista(1, 4)).toBe(4);
    for (const velocidad of [0, -1, 0.24, 4.01, NaN]) {
      expect(() => aTiempoDePista(1, velocidad)).toThrow(/velocidad/);
      expect(() => aTiempoDeReproduccion(1, velocidad)).toThrow(/velocidad/);
      expect(() => bpmEfectivo(90, velocidad)).toThrow(/velocidad/);
    }
  });
});

describe('mitad y doble', () => {
  it('cambian la lectura del tempo', () => {
    expect(mitadDeBpm(174)).toBe(87);
    expect(dobleDeBpm(72.5)).toBe(145);
  });

  it('rechazan un BPM inválido, también el resultante', () => {
    expect(() => mitadDeBpm(0)).toThrow(/BPM/);
    expect(() => dobleDeBpm(600)).toThrow(/BPM/);
  });
});
