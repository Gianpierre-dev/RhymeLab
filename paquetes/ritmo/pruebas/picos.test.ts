import { describe, expect, it } from 'vitest';
import { calcularPicos } from '../src/index';

function picosDe(muestras: readonly number[], ancho: number): [number, number][] {
  const { minimos, maximos } = calcularPicos(Float32Array.from(muestras), ancho);
  return Array.from(minimos, (minimo, columna) => [minimo, maximos[columna] ?? NaN]);
}

describe('picos de forma de onda', () => {
  it.each<[nombre: string, muestras: number[], ancho: number, esperado: [number, number][]]>([
    ['reparte en columnas iguales', [0, 1, -1, 0.5, 0.25, -0.5], 3, [[0, 1], [-1, 0.5], [-0.5, 0.25]]],
    ['una sola columna abarca todo', [0.5, -0.25, 0.75], 1, [[-0.25, 0.75]]],
    ['una columna solo negativa conserva su máximo', [-0.5, -0.25], 1, [[-0.5, -0.25]]],
    ['un ancho no divisible no pierde la última muestra', [0, 0, 0, 0, 1], 2, [[0, 0], [0, 1]]],
    ['con más columnas que muestras las repite', [0.5, -0.5], 4, [[0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [-0.5, -0.5]]],
    ['sin muestras devuelve silencio', [], 2, [[0, 0], [0, 0]]],
  ])('%s', (_nombre, muestras, ancho, esperado) => {
    expect(picosDe(muestras, ancho)).toEqual(esperado);
  });

  it('ningún pico se pierde, sea cual sea el ancho', () => {
    const muestras = new Float32Array(10_007);
    muestras[7919] = 1;
    muestras[10_006] = -1;
    for (const ancho of [1, 3, 640, 1919, 10_006]) {
      const { minimos, maximos } = calcularPicos(muestras, ancho);
      expect(Math.max(...maximos)).toBe(1);
      expect(Math.min(...minimos)).toBe(-1);
    }
  });

  it.each([0, -5, 2.5, NaN])('rechaza un ancho de %d columnas', (ancho) => {
    expect(() => calcularPicos(new Float32Array(10), ancho)).toThrow(/ancho/);
  });
});
