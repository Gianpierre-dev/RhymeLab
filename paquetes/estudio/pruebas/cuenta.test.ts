import { describe, expect, it } from 'vitest';
import { cuentaRegresiva } from '../src/entrenador/cuenta';

const INICIO = { pulso: 0, fraccion: 0, pulsosPorCompas: 4 };
const COMPASES = { unidad: 'compases', cada: 4 } as const;
const SEGUNDOS = { unidad: 'segundos', cada: 10 } as const;

describe('cuentaRegresiva', () => {
  it.each([
    [10, 10, 'segundos', 1],
    [9.01, 10, 'segundos', 0.901],
    [9, 9, 'segundos', 0.9],
    [0.4, 1, 'segundo', 0.04],
  ])('con %s segundos por delante muestra %s %s', (faltan, numero, unidad, restante) => {
    const cuenta = cuentaRegresiva(faltan, SEGUNDOS, { ...INICIO, pulso: 3 });
    expect(cuenta).toMatchObject({ numero, unidad });
    expect(cuenta.restante).toBeCloseTo(restante, 9);
  });

  it.each([
    [4, 0, 0, 4, 'compases', 1],
    [4, 2, 0, 4, 'compases', 0.875],
    [2, 0, 0, 2, 'compases', 0.5],
    [1, 0, 0, 4, 'pulsos', 0.25],
    [1, 3, 0.5, 1, 'pulso', 0.03125],
  ])(
    'a %s compases, pulso %s y fracción %s muestra %s %s',
    (faltan, pulso, fraccion, numero, unidad, restante) => {
      const cuenta = cuentaRegresiva(faltan, COMPASES, { pulso, fraccion, pulsosPorCompas: 4 });
      expect(cuenta).toMatchObject({ numero, unidad });
      expect(cuenta.restante).toBeCloseTo(restante, 9);
    },
  );
});
