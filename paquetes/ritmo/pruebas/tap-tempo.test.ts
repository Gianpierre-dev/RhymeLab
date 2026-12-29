import { describe, expect, it } from 'vitest';
import { bpmDeTap, registrarPulsacion, TAP_VACIO, type TapTempo } from '../src/index';

function pulsar(instantes: readonly number[], inicial: TapTempo = TAP_VACIO): TapTempo {
  return instantes.reduce((tap, instante) => registrarPulsacion(tap, instante), inicial);
}

describe('tap tempo', () => {
  it.each<[nombre: string, instantes: number[], bpm: number | undefined]>([
    ['sin pulsaciones', [], undefined],
    ['una sola pulsación', [3], undefined],
    ['dos pulsaciones', [0, 0.5], 120],
    ['promedia los intervalos', [0, 0.6, 1.1, 1.8, 2.4], 100],
    ['a 2 segundos exactos aún continúa', [0, 2], 30],
    ['pasados 2 segundos se reinicia', [0, 0.5, 1, 3.01], undefined],
    ['tras reiniciar solo cuenta lo nuevo', [0, 0.5, 1, 3.5, 4.5], 60],
  ])('%s', (_nombre, instantes, bpm) => {
    const obtenido = pulsar(instantes);
    if (bpm === undefined) expect(bpmDeTap(obtenido)).toBeUndefined();
    else expect(bpmDeTap(obtenido)).toBeCloseTo(bpm, 9);
  });

  it('solo pesan los últimos ocho intervalos', () => {
    const lentas = [0, 1, 2, 3];
    const siete = Array.from({ length: 7 }, (_, i) => 3 + (i + 1) * 0.5);
    // siete intervalos de 0,5 s y uno de 1 s
    expect(bpmDeTap(pulsar([...lentas, ...siete]))).toBeCloseTo((60 * 8) / 4.5, 9);
    expect(bpmDeTap(pulsar([...lentas, ...siete, 7]))).toBeCloseTo(120, 9);
  });

  it('no modifica el acumulador recibido', () => {
    const antes = pulsar([0, 0.5]);
    registrarPulsacion(antes, 1.5);
    expect(antes.pulsaciones).toEqual([0, 0.5]);
    expect(TAP_VACIO.pulsaciones).toEqual([]);
  });

  it('ignora una pulsación repetida en el mismo instante y rechaza una anterior', () => {
    const tap = pulsar([0, 0.5]);
    expect(registrarPulsacion(tap, 0.5)).toEqual(tap);
    expect(() => registrarPulsacion(tap, 0.4)).toThrow(/anterior/);
    expect(() => registrarPulsacion(tap, NaN)).toThrow(/instante/);
  });
});
