import { describe, expect, it } from 'vitest';
import { patronDeBeat, type Compas, type Instrumento } from '../src/index';

function posiciones(compas: Compas, instrumento: Instrumento): number[] {
  return patronDeBeat(compas)
    .filter((golpe) => golpe.instrumento === instrumento)
    .map(({ pulso, desfase }) => pulso + desfase);
}

describe('patrón del beat sintetizado', () => {
  it.each<[pulsos: number, figura: Compas['figura'], bombo: number[], caja: number[]]>([
    [4, 4, [0, 2], [1, 3]],
    [2, 4, [0], [1]],
    // con grupos impares, los dos últimos son caja
    [3, 4, [0], [1, 2]],
    [5, 4, [0, 2], [1, 3, 4]],
    // compases de corchea: grupos de tres si es divisible; si no, de dos con el último de tres
    [6, 8, [0], [3]],
    [12, 8, [0, 6], [3, 9]],
    [7, 8, [0], [2, 4]],
    [5, 8, [0], [2]],
    [1, 4, [0], []],
  ])('%d/%d: bombo en %j y caja en %j', (pulsos, figura, bombo, caja) => {
    expect(posiciones({ pulsos, figura }, 'bombo')).toEqual(bombo);
    expect(posiciones({ pulsos, figura }, 'caja')).toEqual(caja);
  });

  it('el hi-hat marca corcheas: divide la negra y no divide la corchea', () => {
    expect(posiciones({ pulsos: 3, figura: 4 }, 'hihat')).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
    expect(posiciones({ pulsos: 6, figura: 8 }, 'hihat')).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it.each<Compas>([
    { pulsos: 4, figura: 4 },
    { pulsos: 7, figura: 8 },
    { pulsos: 13, figura: 16 },
  ])('los golpes van en orden, dentro del compás y con intensidad válida ($pulsos/$figura)', (compas) => {
    const golpes = patronDeBeat(compas);
    const tiempos = golpes.map(({ pulso, desfase }) => pulso + desfase);
    expect(tiempos).toEqual([...tiempos].sort((uno, otro) => uno - otro));
    for (const { pulso, desfase, intensidad } of golpes) {
      expect(pulso).toBeLessThan(compas.pulsos);
      expect(desfase).toBeLessThan(1);
      expect(intensidad).toBeGreaterThan(0);
      expect(intensidad).toBeLessThanOrEqual(1);
    }
  });

  it('rechaza un compás inválido', () => {
    expect(() => patronDeBeat({ pulsos: 0, figura: 4 })).toThrow(/compás/);
  });
});
