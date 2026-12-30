import { crearRejilla } from '@rhymelab/ritmo';
import { describe, expect, it } from 'vitest';
import {
  acercar,
  aPixel,
  aTiempo,
  encuadrar,
  lineasVisibles,
  muestrasVisibles,
  seguir,
  ventanaCompleta,
  type Ventana,
} from '../src/logica/onda';

const VENTANA: Ventana = { inicio: 10, duracion: 20, ancho: 1000 };
const REJILLA = crearRejilla({ bpm: 120, compas: { pulsos: 4, figura: 4 }, primerTiempo: 0.5 });

describe('tiempo y píxel', () => {
  it('convierte en los dos sentidos', () => {
    expect(aPixel(VENTANA, 10)).toBe(0);
    expect(aPixel(VENTANA, 20)).toBe(500);
    expect(aTiempo(VENTANA, 1000)).toBe(30);
    for (const x of [0, 1, 333.3, 999]) expect(aPixel(VENTANA, aTiempo(VENTANA, x))).toBeCloseTo(x, 9);
  });

  it('un clic fuera del canvas se queda en el borde', () => {
    expect(aTiempo(VENTANA, -5)).toBe(10);
    expect(aTiempo(VENTANA, 1200)).toBe(30);
  });
});

describe('encuadre', () => {
  it('nunca sale de la pista', () => {
    expect(encuadrar({ inicio: -4, duracion: 20, ancho: 100 }, 60).inicio).toBe(0);
    expect(encuadrar({ inicio: 50, duracion: 20, ancho: 100 }, 60).inicio).toBe(40);
    expect(encuadrar({ inicio: 5, duracion: 90, ancho: 100 }, 60)).toEqual(ventanaCompleta(60, 100));
  });

  it('acerca sin mover el punto que se mira', () => {
    const cerca = acercar(VENTANA, 2, 15, 60);
    expect(cerca.duracion).toBe(10);
    expect(aPixel(cerca, 15)).toBeCloseTo(aPixel(VENTANA, 15), 9);
  });

  it('acerca hasta un segundo y aleja hasta la pista completa', () => {
    expect(acercar(VENTANA, 1000, 15, 60).duracion).toBe(1);
    expect(acercar(VENTANA, 0.001, 15, 60)).toEqual(ventanaCompleta(60, 1000));
    expect(acercar(ventanaCompleta(0.4, 100), 4, 0.2, 0.4).duracion).toBe(0.4);
  });

  it('pasa de página solo cuando el cabezal sale de la vista', () => {
    expect(seguir(VENTANA, 29, 60)).toBe(VENTANA);
    const siguiente = seguir(VENTANA, 30.1, 60);
    expect(aPixel(siguiente, 30.1)).toBeGreaterThanOrEqual(0);
    expect(aPixel(siguiente, 30.1)).toBeLessThan(200);
    expect(aPixel(seguir(VENTANA, 2, 60), 2)).toBeGreaterThanOrEqual(0);
  });
});

describe('muestrasVisibles', () => {
  it('devuelve la parte de la pista que cae en la ventana, sin copiarla', () => {
    const muestras = Float32Array.from({ length: 60 }, (_, i) => i);
    const visibles = muestrasVisibles(muestras, VENTANA, 60);
    expect([visibles[0], visibles.length]).toEqual([10, 20]);
    expect(visibles.buffer).toBe(muestras.buffer);
  });
});

describe('lineasVisibles', () => {
  it('de cerca marca compases y pulsos, solo desde el primer tiempo', () => {
    const lineas = lineasVisibles(REJILLA, { inicio: 0, duracion: 3, ancho: 600 });
    expect(lineas.map(({ x, tipo }) => [Math.round(x), tipo])).toEqual([
      [100, 'compas'],
      [200, 'pulso'],
      [300, 'pulso'],
      [400, 'pulso'],
      [500, 'compas'],
    ]);
    expect(lineas[4]).toMatchObject({ compas: 1 });
  });

  it('quita los pulsos cuando quedarían demasiado juntos', () => {
    const lineas = lineasVisibles(REJILLA, { inicio: 0, duracion: 60, ancho: 900 });
    expect(lineas.every(({ tipo }) => tipo === 'compas')).toBe(true);
    expect(lineas).toHaveLength(30);
  });

  it('de lejos deja uno de cada 2, 4, 8… compases, siempre los mismos', () => {
    const lineas = lineasVisibles(REJILLA, { inicio: 100, duracion: 600, ancho: 900 });
    const compases = lineas.map(({ compas }) => compas);
    expect(compases.every((compas) => compas % 8 === 0)).toBe(true);
    lineas.slice(1).forEach(({ x }, i) => expect(x - (lineas[i]?.x ?? 0)).toBeGreaterThanOrEqual(16));
  });
});
