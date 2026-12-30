import {
  crearRejilla,
  crearReproduccion,
  eventosEntre,
  patronDeBeat,
  type Compas,
} from '@rhymelab/ritmo';
import { describe, expect, it } from 'vitest';
import { golpesDe, golpesPendientes } from '../src/logica/golpes';
import { ponerseAlDia, trozoDeVuelta, trozoInicial } from '../src/logica/trozos';

const CUATRO_CUARTOS: Compas = { pulsos: 4, figura: 4 };

function reproduccionDe(pista: number, compases = 0, bpm = 120) {
  return crearReproduccion({
    rejilla: crearRejilla({ bpm, compas: CUATRO_CUARTOS, primerTiempo: 0 }),
    origen: { reproduccion: 10, pista },
    ...(compases > 0 && { loop: { compasInicial: 1, compases } }),
  });
}

describe('trozos de pista', () => {
  it('sin loop, un solo trozo llega hasta el final de la pista', () => {
    expect(trozoInicial(reproduccionDe(3), 30)).toEqual({ cuando: 10, desde: 3, duracion: 27 });
  });

  it('con loop, el primero llega hasta el fin de la región, también desde antes de ella', () => {
    expect(trozoInicial(reproduccionDe(0.5, 2), 30)).toEqual({
      cuando: 10,
      desde: 0.5,
      duracion: 5.5,
    });
  });

  it('las vueltas de un loop van pegadas durante 10 minutos', () => {
    const reproduccion = reproduccionDe(2, 4, 93.7);
    const vueltas = eventosEntre(reproduccion, 10, 610).filter(({ tipo }) => tipo === 'vuelta');
    const trozos = [
      trozoInicial(reproduccion, 300),
      ...vueltas.map(({ tiempo }) => trozoDeVuelta(reproduccion, tiempo, 300)),
    ];
    expect(trozos.length).toBeGreaterThan(50);
    trozos.slice(1).forEach((trozo, i) => {
      const anterior = trozos[i];
      expect((anterior?.cuando ?? 0) + (anterior?.duracion ?? 0)).toBeCloseTo(
        trozo?.cuando ?? NaN,
        9,
      );
    });
  });

  it('corta el trozo donde acaba la pista y no crea trozos vacíos', () => {
    const reproduccion = reproduccionDe(2, 4);
    expect(trozoDeVuelta(reproduccion, 20, 7)).toEqual({ cuando: 20, desde: 2, duracion: 5 });
    expect(trozoDeVuelta(reproduccion, 20, 2)).toBeNull();
    expect(trozoInicial(reproduccionDe(30), 30)).toBeNull();
  });

  it('un trozo atrasado entra donde debería ir sonando', () => {
    const trozo = { cuando: 10, desde: 2, duracion: 8 };
    expect(ponerseAlDia(trozo, 9)).toBe(trozo);
    expect(ponerseAlDia(trozo, 13)).toEqual({ cuando: 13, desde: 5, duracion: 5 });
    expect(ponerseAlDia(trozo, 18)).toBeNull();
  });
});

describe('golpes del beat', () => {
  const patron = patronDeBeat(CUATRO_CUARTOS);

  it('ubica cada golpe del patrón en su pulso, con las subdivisiones', () => {
    const golpes = golpesDe(patron, eventosEntre(reproduccionDe(0), 10, 11));
    expect(golpes.map(({ instrumento, tiempo }) => [instrumento, tiempo])).toEqual([
      ['bombo', 10],
      ['hihat', 10],
      ['hihat', 10.25],
      ['caja', 10.5],
      ['hihat', 10.5],
      ['hihat', 10.75],
    ]);
  });

  it('en 7/8 el bombo y la caja caen al inicio de cada grupo', () => {
    const compas: Compas = { pulsos: 7, figura: 8 };
    const reproduccion = crearReproduccion({
      rejilla: crearRejilla({ bpm: 120, compas }),
      origen: { reproduccion: 0, pista: 0 },
    });
    const golpes = golpesDe(patronDeBeat(compas), eventosEntre(reproduccion, 0, 1.75));
    expect(
      golpes.filter(({ instrumento }) => instrumento !== 'hihat').map(({ tiempo }) => tiempo),
    ).toEqual([0, 0.5, 1]);
  });

  it('al empezar en mitad de un pulso, suena lo que falta de ese pulso', () => {
    expect(golpesPendientes(patron, reproduccionDe(0.1))).toEqual([
      { instrumento: 'hihat', tiempo: 10.15, intensidad: 0.4 },
    ]);
    expect(golpesPendientes(patron, reproduccionDe(0.3))).toEqual([]);
  });

  it('al empezar justo en un pulso no repite sus golpes: llegan con su evento', () => {
    expect(golpesPendientes(patron, reproduccionDe(0.5))).toEqual([]);
  });
});
