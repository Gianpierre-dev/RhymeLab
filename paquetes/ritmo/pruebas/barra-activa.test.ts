import { describe, expect, it } from 'vitest';
import {
  compasTranscurrido,
  crearLoop,
  crearRejilla,
  crearReproduccion,
  lineaActiva,
  posicionDeReproduccion,
  posicionEn,
} from '../src/index';

describe('compás transcurrido', () => {
  it('sin loop, es el compás de la rejilla', () => {
    expect(compasTranscurrido({ compas: 5, vueltas: 0 })).toBe(5);
    expect(compasTranscurrido({ compas: -1, vueltas: 0 })).toBe(-1);
  });

  it('con loop, cuenta desde su inicio y no retrocede en cada vuelta', () => {
    // 120 BPM en 4/4: cada compás dura 2 s. Loop de 4 compases desde el 8.
    const rejilla = crearRejilla({ bpm: 120, compas: { pulsos: 4, figura: 4 } });
    const loop = crearLoop({ compasInicial: 8, compases: 4 });
    const origen = { reproduccion: 0, pista: 16 };
    const reproduccion = crearReproduccion({ rejilla, origen, loop });
    const compases = Array.from({ length: 10 }, (_, i) => {
      const { tiempoDePista, vueltas } = posicionDeReproduccion(reproduccion, i * 2 + 1);
      return compasTranscurrido({ ...posicionEn(rejilla, tiempoDePista), vueltas }, loop);
    });
    expect(compases).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe('línea activa', () => {
  const TRES_BARRAS = [true, true, true];

  it('avanza una línea por compás', () => {
    expect([0, 1, 2].map((compas) => lineaActiva(compas, 0, TRES_BARRAS))).toEqual([0, 1, 2]);
  });

  it('las líneas vacías no consumen compás', () => {
    const lineas = [false, true, true, false, false, true];
    expect([0, 1, 2].map((compas) => lineaActiva(compas, 0, lineas))).toEqual([1, 2, 5]);
  });

  it('un desfase positivo retrasa la letra y uno negativo la adelanta', () => {
    expect([3, 4, 5].map((compas) => lineaActiva(compas, 4, TRES_BARRAS))).toEqual([null, 0, 1]);
    expect([-1, 0, 1].map((compas) => lineaActiva(compas, -1, TRES_BARRAS))).toEqual([0, 1, 2]);
  });

  it('no hay línea activa antes de la primera barra ni después de la última', () => {
    expect(lineaActiva(-1, 0, TRES_BARRAS)).toBeNull();
    expect(lineaActiva(3, 0, TRES_BARRAS)).toBeNull();
    expect(lineaActiva(0, 0, [false, false])).toBeNull();
  });
});
