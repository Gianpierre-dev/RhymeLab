import { describe, expect, it } from 'vitest';
import { codificarWav } from '../src/index';

const texto = (bytes: Uint8Array, desde: number) =>
  String.fromCharCode(...bytes.subarray(desde, desde + 4));

function leer(canales: readonly Float32Array[], frecuencia: number) {
  const bytes = codificarWav(canales, frecuencia);
  return { bytes, vista: new DataView(bytes.buffer) };
}

describe('codificación WAV', () => {
  it('escribe la cabecera de un PCM estéreo de 16 bits', () => {
    const { bytes, vista } = leer([new Float32Array(3), new Float32Array(3)], 48_000);
    expect(bytes.length).toBe(44 + 12);
    expect([0, 8, 12, 36].map((desde) => texto(bytes, desde))).toEqual([
      'RIFF',
      'WAVE',
      'fmt ',
      'data',
    ]);
    expect(vista.getUint32(4, true)).toBe(36 + 12);
    expect(vista.getUint32(16, true)).toBe(16);
    expect(vista.getUint16(20, true)).toBe(1);
    expect(vista.getUint16(22, true)).toBe(2);
    expect(vista.getUint32(24, true)).toBe(48_000);
    expect(vista.getUint32(28, true)).toBe(48_000 * 4);
    expect(vista.getUint16(32, true)).toBe(4);
    expect(vista.getUint16(34, true)).toBe(16);
    expect(vista.getUint32(40, true)).toBe(12);
  });

  it('en mono, la cabecera dice un canal', () => {
    const { vista } = leer([new Float32Array(5)], 44_100);
    expect(vista.getUint16(22, true)).toBe(1);
    expect(vista.getUint32(28, true)).toBe(44_100 * 2);
    expect(vista.getUint32(40, true)).toBe(10);
  });

  it('intercala los canales y lleva las muestras a 16 bits', () => {
    const { vista } = leer([new Float32Array([1, 0.5]), new Float32Array([-1, 0])], 8_000);
    const muestras = [0, 1, 2, 3].map((i) => vista.getInt16(44 + i * 2, true));
    expect(muestras).toEqual([32_767, -32_767, 16_384, 0]);
  });

  it('una muestra fuera de rango se queda en el tope, sin dar la vuelta', () => {
    const { vista } = leer([new Float32Array([1.5, -1.5])], 8_000);
    expect([vista.getInt16(44, true), vista.getInt16(46, true)]).toEqual([32_767, -32_767]);
  });

  it('rechaza canales de distinto largo o ninguno', () => {
    expect(() => codificarWav([], 8_000)).toThrow(/canal/);
    expect(() => codificarWav([new Float32Array(1), new Float32Array(2)], 8_000)).toThrow(/largo/);
  });
});
