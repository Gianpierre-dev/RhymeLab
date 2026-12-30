import { describe, expect, it } from 'vitest';
import { mezclar, type DefinicionDeMezcla } from '../src/index';

const FRECUENCIA = 10;

function mezclarCon(cambios: Partial<DefinicionDeMezcla>): number[][] {
  const canales = mezclar({
    beat: [new Float32Array(4)],
    voz: new Float32Array(4),
    entrada: { desde: 0, espera: 0 },
    frecuencia: FRECUENCIA,
    volumenDeVoz: 1,
    volumenDeBeat: 1,
    ...cambios,
  });
  return canales.map((canal) => [...canal].map((muestra) => Math.round(muestra * 1e4) / 1e4));
}

describe('mezcla', () => {
  it('suma el beat estéreo y la voz al centro, cada uno con su volumen', () => {
    const obtenido = mezclarCon({
      beat: [new Float32Array([0.4, 0.4]), new Float32Array([0, 0.2])],
      voz: new Float32Array([0.2, -0.2]),
      volumenDeVoz: 0.5,
      volumenDeBeat: 2,
    });
    expect(obtenido).toEqual([
      [0.9, 0.7],
      [0.1, 0.3],
    ]);
  });

  it('un beat mono suena en los dos canales', () => {
    const obtenido = mezclarCon({ beat: [new Float32Array([0.5, 0.25])], voz: new Float32Array(2) });
    expect(obtenido).toEqual([
      [0.5, 0.25],
      [0.5, 0.25],
    ]);
  });

  it('salta el inicio de la voz según la latencia', () => {
    const voz = new Float32Array([0.9, 0.9, 0.1, 0.2]);
    const [izquierdo] = mezclarCon({ voz, entrada: { desde: 0.2, espera: 0 } });
    expect(izquierdo).toEqual([0.1, 0.2, 0, 0]);
  });

  it('atrasa la voz cuando tiene que esperar', () => {
    const voz = new Float32Array([0.1, 0.2]);
    const [izquierdo] = mezclarCon({ voz, entrada: { desde: 0, espera: 0.1 } });
    expect(izquierdo).toEqual([0, 0.1, 0.2, 0]);
  });

  it('dura lo que el más largo: no corta la voz', () => {
    const voz = new Float32Array([0.1, 0.1, 0.1]);
    const [izquierdo] = mezclarCon({ beat: [new Float32Array([0.2])], voz });
    expect(izquierdo).toEqual([0.3, 0.1, 0.1]);
  });

  it('si la suma satura, baja todo por igual en lugar de recortar', () => {
    const [izquierdo = []] = mezclarCon({
      beat: [new Float32Array([1, 0.5, -0.5, 0])],
      voz: new Float32Array([1, 0.5, -0.5, 0.5]),
    });
    expect(Math.max(...izquierdo.map(Math.abs))).toBeLessThan(1);
    // Se conservan las proporciones: 2, 1, -1 y 0,5.
    const [mayor = 0, segunda = 0, tercera = 0, cuarta = 0] = izquierdo;
    expect(mayor).toBeGreaterThan(0.95);
    expect([segunda / mayor, tercera / mayor, cuarta / mayor]).toEqual([
      expect.closeTo(0.5, 3),
      expect.closeTo(-0.5, 3),
      expect.closeTo(0.25, 3),
    ]);
  });

  it('rechaza volúmenes que no valen', () => {
    expect(() => mezclarCon({ volumenDeVoz: -1 })).toThrow(/volumen/);
    expect(() => mezclarCon({ volumenDeBeat: NaN })).toThrow(/volumen/);
  });
});
