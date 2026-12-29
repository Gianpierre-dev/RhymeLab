import { describe, expect, it } from 'vitest';
import { detectarTempo, type Compas } from '../src/index';
import { crearAzar } from './azar';
import { FRECUENCIA_DE_MUESTREO, sintetizarPista, type EstiloDePista } from './pistas-sinteticas';

const TOLERANCIA_DE_BPM = 1;
const TOLERANCIA_DE_PRIMER_TIEMPO = 0.01;
const CUATRO_CUARTOS: Compas = { pulsos: 4, figura: 4 };
const TRES_CUARTOS: Compas = { pulsos: 3, figura: 4 };

type Caso = [estilo: EstiloDePista, bpm: number, primerTiempo: number, compas: Compas, ruido: number];

describe('detección sobre pistas sintéticas de 30 s', () => {
  it.each<Caso>([
    ['clics', 60, 0, CUATRO_CUARTOS, 0.02],
    ['clics', 90, 0.35, CUATRO_CUARTOS, 0.02],
    ['clics', 127.5, 1.234, CUATRO_CUARTOS, 0.05],
    ['clics', 180, 0.1, CUATRO_CUARTOS, 0.02],
    ['bombos', 60, 0.5, CUATRO_CUARTOS, 0.05],
    ['bombos', 75.5, 0.8, CUATRO_CUARTOS, 0.05],
    ['bombos', 110, 2.4, CUATRO_CUARTOS, 0.05],
    ['bombos', 174, 0.21, CUATRO_CUARTOS, 0.05],
    ['beat', 60, 0.7, CUATRO_CUARTOS, 0.02],
    ['beat', 72, 0, CUATRO_CUARTOS, 0.02],
    ['beat', 92.3, 0.417, CUATRO_CUARTOS, 0.05],
    ['beat', 100, 3.05, CUATRO_CUARTOS, 0.02],
    ['beat', 140, 0.25, CUATRO_CUARTOS, 0.02],
    ['beat', 180, 0.6, CUATRO_CUARTOS, 0.02],
    ['beat', 84, 0.33, TRES_CUARTOS, 0.02],
    ['beat', 120, 1.1, TRES_CUARTOS, 0.05],
    ['beat', 165, 0.9, TRES_CUARTOS, 0.02],
  ])('%s a %d BPM desde %d s', (estilo, bpm, primerTiempo, compas, ruido) => {
    const muestras = sintetizarPista({
      estilo,
      bpm,
      primerTiempo,
      compas,
      ruido,
      duracion: 30,
      semilla: Math.round(bpm * 10),
    });
    const deteccion = detectarTempo(muestras, FRECUENCIA_DE_MUESTREO);
    console.info(
      `${estilo} ${compas.pulsos}/${compas.figura}: real ${bpm} BPM, ${primerTiempo} s; ` +
        `detectado ${deteccion?.bpm.toFixed(3)} BPM, ${deteccion?.primerTiempo.toFixed(4)} s, ` +
        `confianza ${deteccion?.confianza.toFixed(2)}`,
    );

    expect(Math.abs((deteccion?.bpm ?? 0) - bpm)).toBeLessThanOrEqual(TOLERANCIA_DE_BPM);
    expect(Math.abs((deteccion?.primerTiempo ?? Infinity) - primerTiempo)).toBeLessThanOrEqual(
      TOLERANCIA_DE_PRIMER_TIEMPO,
    );
    expect(deteccion?.confianza).toBeGreaterThan(0.5);
    expect(deteccion?.confianza).toBeLessThanOrEqual(1);
  });

  it.each([70, 85, 94, 110, 140, 165])(
    'con el bombo sincopado a %d BPM propone el tempo real, su mitad o su doble',
    (bpm) => {
      const primerTiempo = 0.6;
      const muestras = sintetizarPista({
        estilo: 'sincopado',
        bpm,
        primerTiempo,
        compas: CUATRO_CUARTOS,
        ruido: 0.02,
        duracion: 30,
        semilla: bpm,
      });
      const deteccion = detectarTempo(muestras, FRECUENCIA_DE_MUESTREO);
      console.info(
        `sincopado: real ${bpm} BPM, ${primerTiempo} s; detectado ${deteccion?.bpm.toFixed(3)} BPM, ` +
          `${deteccion?.primerTiempo.toFixed(4)} s, confianza ${deteccion?.confianza.toFixed(2)}`,
      );

      const errores = [0.5, 1, 2].map((factor) => Math.abs((deteccion?.bpm ?? 0) - bpm * factor));
      expect(Math.min(...errores)).toBeLessThanOrEqual(TOLERANCIA_DE_BPM);
      expect(deteccion?.primerTiempo).toBeCloseTo(primerTiempo, 2);
    },
  );

  it('funciona con otra frecuencia de muestreo', () => {
    const frecuenciaDeMuestreo = 22_050;
    const muestras = sintetizarPista({
      estilo: 'beat',
      bpm: 95,
      primerTiempo: 0.5,
      compas: CUATRO_CUARTOS,
      ruido: 0.02,
      duracion: 20,
      semilla: 3,
      frecuenciaDeMuestreo,
    });
    const deteccion = detectarTempo(muestras, frecuenciaDeMuestreo);
    expect(Math.abs((deteccion?.bpm ?? 0) - 95)).toBeLessThanOrEqual(TOLERANCIA_DE_BPM);
    expect(deteccion?.primerTiempo).toBeCloseTo(0.5, 1);
  });
});

describe('sin un tempo que proponer', () => {
  it('no propone nada con silencio ni con una pista demasiado corta', () => {
    expect(detectarTempo(new Float32Array(FRECUENCIA_DE_MUESTREO * 10), FRECUENCIA_DE_MUESTREO)).toBeUndefined();
    expect(detectarTempo(new Float32Array(0), FRECUENCIA_DE_MUESTREO)).toBeUndefined();
    const corta = sintetizarPista({
      estilo: 'clics',
      bpm: 120,
      primerTiempo: 0,
      compas: CUATRO_CUARTOS,
      ruido: 0,
      duracion: 3,
      semilla: 1,
    });
    expect(detectarTempo(corta, FRECUENCIA_DE_MUESTREO)).toBeUndefined();
  });

  it('con ruido sin pulso la confianza es baja', () => {
    const azar = crearAzar(11);
    const ruido = Float32Array.from({ length: FRECUENCIA_DE_MUESTREO * 20 }, () => azar() - 0.5);
    expect(detectarTempo(ruido, FRECUENCIA_DE_MUESTREO)?.confianza ?? 0).toBeLessThan(0.3);
  });

  it.each([0, -44_100, NaN])('rechaza una frecuencia de muestreo de %d Hz', (frecuencia) => {
    expect(() => detectarTempo(new Float32Array(10), frecuencia)).toThrow(/frecuencia de muestreo/);
  });
});

describe('pista de 3 minutos a 44,1 kHz', () => {
  it('termina en menos de 2 s y no acumula deriva hasta el final', () => {
    const bpm = 93.7;
    const duracion = 180;
    const muestras = sintetizarPista({
      estilo: 'beat',
      bpm,
      primerTiempo: 0.4,
      compas: CUATRO_CUARTOS,
      ruido: 0.03,
      duracion,
      semilla: 5,
    });

    const inicio = performance.now();
    const deteccion = detectarTempo(muestras, FRECUENCIA_DE_MUESTREO);
    const milisegundos = performance.now() - inicio;
    console.info(
      `3 minutos: ${milisegundos.toFixed(0)} ms, ${deteccion?.bpm.toFixed(4)} BPM, ` +
        `${deteccion?.primerTiempo.toFixed(4)} s`,
    );

    expect(milisegundos).toBeLessThan(2000);
    // Desfase de la rejilla propuesta en el último pulso de la pista.
    const pulsos = Math.floor(((duracion - 0.4) * bpm) / 60);
    const ultimoReal = 0.4 + (pulsos * 60) / bpm;
    const ultimoPropuesto = (deteccion?.primerTiempo ?? 0) + (pulsos * 60) / (deteccion?.bpm ?? 1);
    expect(Math.abs(ultimoPropuesto - ultimoReal)).toBeLessThan(0.02);
  });
});
