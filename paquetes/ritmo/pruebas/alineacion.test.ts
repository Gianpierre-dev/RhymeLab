import { describe, expect, it } from 'vitest';
import {
  clicsDeEntrada,
  crearRejilla,
  entradaDeVoz,
  estimarLatencia,
  inicioDeCompasEn,
} from '../src/index';

const CUATRO_CUARTOS = { pulsos: 4, figura: 4 } as const;

describe('latencia estimada', () => {
  it('suma las partes e ignora las que el navegador no informa', () => {
    expect(estimarLatencia([0.01, 0.02, 0.005])).toBeCloseTo(0.035, 12);
    expect(estimarLatencia([0.01, undefined, NaN, -1])).toBeCloseTo(0.01, 12);
    expect(estimarLatencia([undefined])).toBe(0);
  });
});

describe('entrada de la voz', () => {
  it('sin latencia, salta lo capturado antes de que empezara el beat', () => {
    const { desde, espera } = entradaDeVoz({ inicioDeCaptura: 10, inicioDelBeat: 12.5, latencia: 0 });
    expect(desde).toBeCloseTo(2.5, 12);
    expect(espera).toBe(0);
  });

  it('la latencia adelanta la voz: se salta también lo que tardó en llegar', () => {
    const { desde, espera } = entradaDeVoz({ inicioDeCaptura: 5, inicioDelBeat: 5, latencia: 0.04 });
    expect(desde).toBeCloseTo(0.04, 12);
    expect(espera).toBe(0);
  });

  it('una latencia negativa la atrasa', () => {
    const { desde, espera } = entradaDeVoz({ inicioDeCaptura: 5, inicioDelBeat: 5, latencia: -0.03 });
    expect(desde).toBe(0);
    expect(espera).toBeCloseTo(0.03, 12);
  });

  it('un golpe capturado con retraso cae sobre el golpe del beat', () => {
    // El beat empieza en 3 s y golpea 1,5 s después; el micrófono lo recibe 0,08 s más tarde.
    const inicioDeCaptura = 0.7;
    const golpeEnLaCaptura = 3 + 1.5 + 0.08 - inicioDeCaptura;
    const { desde, espera } = entradaDeVoz({ inicioDeCaptura, inicioDelBeat: 3, latencia: 0.08 });
    expect(espera + golpeEnLaCaptura - desde).toBeCloseTo(1.5, 12);
  });

  it('rechaza tiempos que no son números', () => {
    const captura = { inicioDeCaptura: 0, inicioDelBeat: 0, latencia: NaN };
    expect(() => entradaDeVoz(captura)).toThrow(/latencia/);
  });
});

describe('inicio del compás donde se empieza a grabar', () => {
  // Cada compás dura 2 s; el primer golpe cae en 0,5 s.
  const rejilla = crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS, primerTiempo: 0.5 });

  it.each([
    ['en mitad de un compás, vuelve a su inicio', 5.9, 4.5],
    ['justo en un límite, se queda', 4.5, 4.5],
    ['antes del primer golpe, espera al primero', 0, 0.5],
  ])('%s', (_nombre, tiempo, esperado) => {
    expect(inicioDeCompasEn(rejilla, tiempo)).toBeCloseTo(esperado, 12);
  });

  it('con un primer tiempo tardío, usa el compás anterior que cabe en la pista', () => {
    const tardia = crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS, primerTiempo: 4.5 });
    expect(inicioDeCompasEn(tardia, 0)).toBeCloseTo(0.5, 12);
  });
});

describe('cuenta de entrada', () => {
  it('dura un compás y termina donde empieza el beat', () => {
    const rejilla = crearRejilla({ bpm: 120, compas: { pulsos: 3, figura: 4 } });
    const clics = clicsDeEntrada(rejilla, 1, 10);
    expect(clics.map(({ esPrimero }) => esPrimero)).toEqual([true, false, false]);
    [8.5, 9, 9.5].forEach((tiempo, i) => expect(clics[i]?.tiempo).toBeCloseTo(tiempo, 12));
  });

  it('sigue la velocidad de la pista', () => {
    const rejilla = crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS });
    const clics = clicsDeEntrada(rejilla, 0.5, 10);
    [6, 7, 8, 9].forEach((tiempo, i) => expect(clics[i]?.tiempo).toBeCloseTo(tiempo, 12));
  });
});
