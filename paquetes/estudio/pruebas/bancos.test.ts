import { describe, expect, it } from 'vitest';
import { MODOS_DE_ENTRENAMIENTO } from '../src/almacen/tipos';
import { BANCOS } from '../src/entrenador/bancos';

const MINIMO = 100;
const sinTildes = (texto: string) => texto.toLowerCase().normalize('NFD').replace(/[\u0300\u0301]/g, '');

const FORMAS = {
  palabras: /^[a-záéíóúüñ]+$/,
  conceptos: /^[A-ZÁÉÍÓÚÑ][a-záéíóúüñ, ]+$/,
  terminaciones: /^-[a-záéíóúüñ]{2,7}$/,
  situaciones: /^[A-ZÁÉÍÓÚÑ][a-záéíóúüñ, ]+$/,
} as const;

describe.each(MODOS_DE_ENTRENAMIENTO)('banco de %s', (modo) => {
  const banco = BANCOS[modo];

  it(`tiene al menos ${MINIMO} entradas`, () => {
    expect(banco.length).toBeGreaterThanOrEqual(MINIMO);
  });

  it('no repite ninguna, tampoco cambiando mayúsculas', () => {
    const vistas = new Set<string>();
    const repetidas = banco.filter((entrada) => {
      const forma = entrada.toLowerCase();
      return vistas.size === vistas.add(forma).size;
    });
    expect(repetidas).toEqual([]);
  });

  it('todas tienen la forma de su modo, sin espacios sobrantes', () => {
    expect(banco.length).toBeGreaterThan(0);
    const malas = banco.filter(
      (entrada) => !FORMAS[modo].test(entrada) || entrada !== entrada.trim() || / {2}/.test(entrada),
    );
    expect(malas).toEqual([]);
  });
});

describe('entre bancos', () => {
  it('las terminaciones no se diferencian solo por la tilde', () => {
    const formas = BANCOS.terminaciones.map(sinTildes);
    expect(formas).toHaveLength(new Set(formas).size);
    expect(formas.length).toBeGreaterThan(0);
  });

  it('un estímulo no está en dos modos', () => {
    const todas = MODOS_DE_ENTRENAMIENTO.flatMap((modo) => BANCOS[modo]).map(sinTildes);
    expect(todas.length).toBeGreaterThanOrEqual(MINIMO * MODOS_DE_ENTRENAMIENTO.length);
    expect(todas.filter((entrada, i) => todas.indexOf(entrada) !== i)).toEqual([]);
  });
});
