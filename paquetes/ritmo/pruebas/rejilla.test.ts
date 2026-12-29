import { describe, expect, it } from 'vitest';
import {
  ajustarACompas,
  ajustarAPulso,
  crearRejilla,
  posicionEn,
  tiempoDeCompas,
  tiempoDePulso,
  type Compas,
  type UnidadDelBpm,
} from '../src/index';

const CUATRO_CUARTOS: Compas = { pulsos: 4, figura: 4 };

describe('duraciones', () => {
  it.each<[bpm: number, pulsos: number, figura: Compas['figura'], pulso: number, compas: number]>([
    [120, 4, 4, 0.5, 2],
    [90, 3, 4, 2 / 3, 2],
    [120, 6, 8, 0.25, 1.5],
    [100, 5, 4, 0.6, 3],
    [140, 7, 8, 60 / 280, 1.5],
    [60, 2, 2, 2, 4],
    [60, 11, 16, 0.25, 2.75],
    [93.7, 1, 4, 60 / 93.7, 60 / 93.7],
  ])('%d BPM en %d/%d: pulso de %d s y compás de %d s', (bpm, pulsos, figura, pulso, compas) => {
    const rejilla = crearRejilla({ bpm, compas: { pulsos, figura } });
    expect(rejilla.duracionDePulso).toBeCloseTo(pulso, 12);
    expect(rejilla.duracionDeCompas).toBeCloseTo(compas, 12);
  });

  it.each<[nombre: string, compas: Compas, unidad: UnidadDelBpm, duracion: number]>([
    ['6/8 con negra con puntillo', { pulsos: 6, figura: 8 }, { figura: 4, puntillo: true }, 2],
    ['6/8 con corchea', { pulsos: 6, figura: 8 }, { figura: 8, puntillo: false }, 6],
    ['2/2 con blanca', { pulsos: 2, figura: 2 }, { figura: 2, puntillo: false }, 2],
  ])('a 60 BPM, %s', (_nombre, compas, unidadDelBpm, duracion) => {
    expect(crearRejilla({ bpm: 60, compas, unidadDelBpm }).duracionDeCompas).toBeCloseTo(duracion, 12);
  });
});

describe('índice → tiempo', () => {
  it.each([
    [0, 1.5],
    [1, 2],
    [5, 4],
    [-1, 1],
    [-4, -0.5],
  ])('el pulso %d empieza en %d s', (indice, tiempo) => {
    const rejilla = crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS, primerTiempo: 1.5 });
    expect(tiempoDePulso(rejilla, indice)).toBe(tiempo);
  });

  it.each([
    [0, 1.5],
    [3, 7.5],
    [-1, -0.5],
  ])('el compás %d empieza en %d s', (indice, tiempo) => {
    const rejilla = crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS, primerTiempo: 1.5 });
    expect(tiempoDeCompas(rejilla, indice)).toBe(tiempo);
  });
});

describe('tiempo → posición', () => {
  it.each([
    // en el límite exacto empieza el pulso nuevo
    [1.5, 0, 0, 0],
    [2, 0, 1, 0],
    [3.5, 1, 0, 0],
    // justo antes sigue el anterior
    [3.499, 0, 3, 0.998],
    [1.75, 0, 0, 0.5],
    // antes del primer tiempo
    [1.25, -1, 3, 0.5],
    [0, -1, 1, 0],
    [-0.5, -1, 0, 0],
    [-0.75, -2, 3, 0.5],
  ])('%d s → compás %d, pulso %d, fracción %d', (tiempo, compas, pulso, fraccion) => {
    const rejilla = crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS, primerTiempo: 1.5 });
    const posicion = posicionEn(rejilla, tiempo);
    expect(posicion).toMatchObject({ compas, pulso, indiceDePulso: compas * 4 + pulso });
    expect(posicion.fraccion).toBeCloseTo(fraccion, 9);
  });

  it('en 7/8 cada compás tiene siete pulsos', () => {
    const rejilla = crearRejilla({ bpm: 120, compas: { pulsos: 7, figura: 8 } });
    expect(posicionEn(rejilla, 1.7)).toMatchObject({ compas: 0, pulso: 6 });
    expect(posicionEn(rejilla, 1.75)).toMatchObject({ compas: 1, pulso: 0 });
  });

  it.each([93.7, 88.123, 141.4, 60, 179.99])(
    'a %d BPM el inicio calculado de cada pulso cae en ese pulso, sin error de redondeo',
    (bpm) => {
      const rejilla = crearRejilla({ bpm, compas: { pulsos: 5, figura: 4 }, primerTiempo: 0.3337 });
      const fallidos: number[] = [];
      for (let indice = -500; indice < 50_000; indice += 1) {
        const tiempo = tiempoDePulso(rejilla, indice);
        const enElLimite = posicionEn(rejilla, tiempo);
        const antes = posicionEn(rejilla, tiempo - 1e-7);
        if (enElLimite.indiceDePulso !== indice || enElLimite.fraccion !== 0) fallidos.push(indice);
        if (antes.indiceDePulso !== indice - 1 || antes.fraccion >= 1) fallidos.push(indice);
      }
      expect(fallidos).toEqual([]);
    },
  );
});

describe('ajuste a la rejilla', () => {
  it.each([
    [1.6, 1.5],
    [1.8, 2],
    // a mitad de camino va al siguiente
    [1.75, 2],
    [1.1, 1],
    [-0.4, -0.5],
  ])('%d s se ajusta al pulso de %d s', (tiempo, esperado) => {
    const rejilla = crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS, primerTiempo: 1.5 });
    expect(ajustarAPulso(rejilla, tiempo)).toBe(esperado);
  });

  it.each([
    [2.4, 1.5],
    [2.5, 3.5],
    [0.4, -0.5],
  ])('%d s se ajusta al compás de %d s', (tiempo, esperado) => {
    const rejilla = crearRejilla({ bpm: 120, compas: CUATRO_CUARTOS, primerTiempo: 1.5 });
    expect(ajustarACompas(rejilla, tiempo)).toBe(esperado);
  });
});

describe('entradas inválidas', () => {
  it.each([0, -90, NaN, Infinity, 1001])('rechaza %d BPM', (bpm) => {
    expect(() => crearRejilla({ bpm, compas: CUATRO_CUARTOS })).toThrow(/BPM/);
  });

  it.each([
    [0, 4],
    [-3, 4],
    [3.5, 4],
    [65, 4],
    [4, 3],
    [4, 0],
    [4, 64],
  ])('rechaza el compás %d/%d', (pulsos, figura) => {
    const compas = { pulsos, figura } as Compas;
    expect(() => crearRejilla({ bpm: 90, compas })).toThrow(/compás/);
  });

  it('rechaza una figura de pulso desconocida', () => {
    const unidadDelBpm = { figura: 5, puntillo: false } as unknown as UnidadDelBpm;
    expect(() => crearRejilla({ bpm: 90, compas: CUATRO_CUARTOS, unidadDelBpm })).toThrow(/figura/);
  });

  it('rechaza tiempos no finitos e índices no enteros', () => {
    expect(() => crearRejilla({ bpm: 90, compas: CUATRO_CUARTOS, primerTiempo: NaN })).toThrow(
      /primer tiempo/,
    );
    const rejilla = crearRejilla({ bpm: 90, compas: CUATRO_CUARTOS });
    expect(() => posicionEn(rejilla, Infinity)).toThrow(/tiempo/);
    expect(() => tiempoDePulso(rejilla, 1.5)).toThrow(/índice/);
  });
});
