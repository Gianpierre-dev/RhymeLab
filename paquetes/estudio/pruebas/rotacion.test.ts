import { describe, expect, it } from 'vitest';
import { Rotacion, Rotaciones } from '../src/entrenador/rotacion';

const BANCO = Array.from({ length: 20 }, (_, i) => `estímulo ${i}`);

/** Los toma de uno en uno, como una sesión tras otra. */
function tomar(rotacion: Rotacion, cantidad: number): string[] {
  return Array.from({ length: cantidad }, () => {
    const estimulo = rotacion.ver(0);
    rotacion.avanzar(1);
    return estimulo;
  });
}

describe('Rotacion', () => {
  it('muestra todo el banco antes de repetir, en cada vuelta', () => {
    const rotacion = new Rotacion(BANCO, 1);
    for (let vuelta = 0; vuelta < 5; vuelta += 1) {
      expect(tomar(rotacion, BANCO.length).toSorted()).toEqual(BANCO.toSorted());
    }
  });

  it('baraja, y vuelve a barajar en otro orden al agotarse', () => {
    const rotacion = new Rotacion(BANCO, 1);
    const primera = tomar(rotacion, BANCO.length);
    expect(primera).not.toEqual(BANCO);
    expect(tomar(rotacion, BANCO.length)).not.toEqual(primera);
  });

  it('al volver a barajar no repite de inmediato el último', () => {
    for (let semilla = 0; semilla < 200; semilla += 1) {
      const orden = tomar(new Rotacion(['a', 'b', 'c'], semilla), 30);
      expect(orden.filter((estimulo, i) => estimulo === orden[i - 1])).toEqual([]);
    }
  });

  it('la misma semilla da el mismo orden y otra semilla, otro', () => {
    const orden = tomar(new Rotacion(BANCO, 7), 50);
    expect(tomar(new Rotacion(BANCO, 7), 50)).toEqual(orden);
    expect(tomar(new Rotacion(BANCO, 8), 50)).not.toEqual(orden);
  });

  it('el primer lugar se reparte entre todo el banco', () => {
    const primeros = new Set(
      Array.from({ length: 400 }, (_, semilla) => new Rotacion(BANCO, semilla).ver(0)),
    );
    expect(primeros.size).toBe(BANCO.length);
  });

  it('ver no consume: anticipa exactamente lo que vendrá, también en la vuelta siguiente', () => {
    const rotacion = new Rotacion(BANCO, 3);
    const previstos = Array.from({ length: 30 }, (_, i) => rotacion.ver(i));
    expect(tomar(rotacion, 30)).toEqual(previstos);
  });

  it('avanzar varios equivale a tomarlos', () => {
    const [una, otra] = [new Rotacion(BANCO, 3), new Rotacion(BANCO, 3)];
    una.avanzar(27);
    tomar(otra, 27);
    expect(una.ver(0)).toBe(otra.ver(0));
  });

  it('con un solo estímulo lo repite, y sin ninguno avisa', () => {
    expect(tomar(new Rotacion(['a'], 1), 3)).toEqual(['a', 'a', 'a']);
    expect(() => new Rotacion([], 1)).toThrow('vacío');
  });
});

describe('Rotaciones', () => {
  it('cada modo sigue por donde iba, sin mezclarse con otro', () => {
    let semilla = 0;
    const rotaciones = new Rotaciones({ uno: BANCO, dos: BANCO }, () => (semilla += 1));
    const primera = tomar(rotaciones.de('uno'), 12);
    tomar(rotaciones.de('dos'), 5);
    const segunda = tomar(rotaciones.de('uno'), 8);
    expect([...primera, ...segunda].toSorted()).toEqual(BANCO.toSorted());
    expect(semilla).toBe(2);
  });
});
