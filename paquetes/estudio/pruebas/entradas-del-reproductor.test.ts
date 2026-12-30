import { describe, expect, it } from 'vitest';
import {
  esArchivoDeAudio,
  formatear,
  leerBpm,
  leerEntero,
  leerNumero,
  mezclarAMono,
} from '../src/logica/entradas-del-reproductor';

describe('números escritos por el usuario', () => {
  it.each([
    ['92', 92],
    [' 92,5 ', 92.5],
    ['92.5', 92.5],
  ])('lee «%s»', (texto, esperado) => {
    expect(leerBpm(texto)).toBe(esperado);
  });

  it.each(['', 'rápido', '92 bpm', '1e2', '-90', '19', '401', 'Infinity', '1,2,3'])(
    'rechaza «%s» como BPM',
    (texto) => {
      expect(leerBpm(texto)).toBeUndefined();
    },
  );

  it('respeta los límites, incluidos', () => {
    expect(leerNumero('0', 0, 10)).toBe(0);
    expect(leerNumero('10', 0, 10)).toBe(10);
    expect(leerNumero('10,1', 0, 10)).toBeUndefined();
  });

  it('un entero no admite decimales', () => {
    expect(leerEntero('7', 1, 64)).toBe(7);
    expect(leerEntero('7,5', 1, 64)).toBeUndefined();
    expect(leerEntero('0', 1, 64)).toBeUndefined();
  });

  it('muestra con coma y sin ceros de relleno', () => {
    expect(formatear(92.0003, 2)).toBe('92');
    expect(formatear(92.456, 2)).toBe('92,46');
    expect(leerNumero(formatear(1234.5, 3), 0, 9999)).toBe(1234.5);
  });
});

describe('esArchivoDeAudio', () => {
  it.each(['beat.mp3', 'BEAT.WAV', 'mi.beat.final.ogg'])('acepta %s', (nombre) => {
    expect(esArchivoDeAudio(nombre)).toBe(true);
  });

  it.each(['beat.flac', 'mp3', 'beat.mp3.zip', ''])('rechaza «%s»', (nombre) => {
    expect(esArchivoDeAudio(nombre)).toBe(false);
  });
});

describe('mezclarAMono', () => {
  it('promedia los canales', () => {
    const mono = mezclarAMono([Float32Array.of(1, 0, -1), Float32Array.of(0, 0, -1)]);
    expect([...mono]).toEqual([0.5, 0, -1]);
  });

  it('una pista mono se usa tal cual', () => {
    const canal = Float32Array.of(0.25);
    expect(mezclarAMono([canal])).toBe(canal);
  });
});
