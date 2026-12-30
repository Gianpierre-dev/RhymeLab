import { posicionEn, type Compas } from '@rhymelab/ritmo';
import { describe, expect, it } from 'vitest';
import {
  AJUSTES_DE_RITMO_INICIALES,
  bpmDesdeTap,
  crearTramo,
  inicioDelTransporte,
  necesitaEstirar,
  rejillaDe,
  reubicar,
  ultimoCompas,
  unidadDelBpm,
  type AjustesDeRitmo,
} from '../src/logica/transporte';

const ORIGEN = { reproduccion: 5, pista: 0 };

function ajustes(cambios: Partial<AjustesDeRitmo> = {}): AjustesDeRitmo {
  return { ...AJUSTES_DE_RITMO_INICIALES, bpm: 120, ...cambios };
}

describe('unidadDelBpm', () => {
  it.each<[Compas, boolean]>([
    [{ pulsos: 6, figura: 8 }, true],
    [{ pulsos: 9, figura: 8 }, true],
    [{ pulsos: 12, figura: 8 }, true],
    [{ pulsos: 7, figura: 8 }, false],
    [{ pulsos: 3, figura: 8 }, false],
    [{ pulsos: 3, figura: 4 }, false],
    [{ pulsos: 6, figura: 4 }, false],
  ])('%o cuenta la negra, con puntillo: %s', (compas, puntillo) => {
    expect(unidadDelBpm(compas)).toEqual({ figura: 4, puntillo });
  });
});

describe('rejillaDe', () => {
  it('en 6/8 a 60 BPM caben dos negras con puntillo por compás', () => {
    const rejilla = rejillaDe(ajustes({ bpm: 60, compas: { pulsos: 6, figura: 8 } }), true);
    expect(rejilla.duracionDeCompas).toBeCloseTo(2, 12);
  });

  it('el primer tiempo solo cuenta cuando hay pista', () => {
    expect(rejillaDe(ajustes({ primerTiempo: 0.7 }), true).primerTiempo).toBe(0.7);
    expect(rejillaDe(ajustes({ primerTiempo: 0.7 }), false).primerTiempo).toBe(0);
  });
});

describe('crearTramo', () => {
  const conLoop = { loopActivo: true, loop: { compasInicial: 1, compases: 4 } };

  it('el beat sintetizado no tiene final, loop, velocidad ni tono', () => {
    const tramo = crearTramo(ajustes({ ...conLoop, velocidad: 0.5, tono: 3 }), null, ORIGEN);
    expect(tramo.fin).toBeNull();
    expect(tramo.tono).toBe(0);
    expect(tramo.reproduccion).toMatchObject({ velocidad: 1, loop: undefined });
  });

  it('la pista termina según lo que falta y la velocidad', () => {
    const origen = { reproduccion: 5, pista: 4 };
    expect(crearTramo(ajustes({ velocidad: 0.5, tono: -2 }), 10, origen)).toMatchObject({
      fin: 17,
      tono: -2,
    });
  });

  it('con loop no termina', () => {
    const tramo = crearTramo(ajustes(conLoop), 30, ORIGEN);
    expect(tramo.fin).toBeNull();
    expect(tramo.reproduccion.loop).toEqual(conLoop.loop);
  });

  it('ignora un loop que empieza después del final de la pista', () => {
    const tramo = crearTramo(
      ajustes({ loopActivo: true, loop: { compasInicial: 20, compases: 4 } }),
      30,
      ORIGEN,
    );
    expect(tramo.reproduccion.loop).toBeUndefined();
    expect(tramo.fin).toBe(35);
  });
});

describe('reubicar', () => {
  const lenta = rejillaDe(ajustes({ bpm: 60 }), false);
  const rapida = rejillaDe(ajustes({ bpm: 120 }), false);
  const deTres = rejillaDe(ajustes({ bpm: 60, compas: { pulsos: 3, figura: 4 } }), false);

  it('la pista sigue en el mismo punto aunque cambie la rejilla', () => {
    expect(reubicar(lenta, rapida, true, 7.3)).toBe(7.3);
  });

  it('el beat conserva compás, pulso y fracción al cambiar el BPM', () => {
    const antes = posicionEn(lenta, 9.25);
    const despues = posicionEn(rapida, reubicar(lenta, rapida, false, 9.25));
    expect(despues).toMatchObject({ compas: antes.compas, pulso: antes.pulso });
    expect(despues.fraccion).toBeCloseTo(antes.fraccion, 9);
  });

  it('el beat empieza de nuevo su compás al cambiar el tipo de compás', () => {
    const posicion = posicionEn(deTres, reubicar(lenta, deTres, false, 9.25));
    expect(posicion).toMatchObject({ compas: 2, pulso: 0, fraccion: 0 });
  });
});

describe('transporte', () => {
  it('vuelve al inicio del loop, de la pista o del beat', () => {
    const conLoop = ajustes({ loopActivo: true, loop: { compasInicial: 2, compases: 4 } });
    expect(inicioDelTransporte(conLoop, 60)).toBe(4);
    expect(inicioDelTransporte(conLoop, null)).toBe(0);
    expect(inicioDelTransporte(conLoop, 3)).toBe(0);
    expect(inicioDelTransporte(ajustes({ primerTiempo: 0.4 }), 60)).toBe(0);
  });

  it('solo estira cuando cambia la velocidad o el tono', () => {
    expect(necesitaEstirar(ajustes())).toBe(false);
    expect(necesitaEstirar(ajustes({ velocidad: 0.9 }))).toBe(true);
    expect(necesitaEstirar(ajustes({ tono: 1 }))).toBe(true);
  });

  it('el último compás es el que empieza antes del final de la pista', () => {
    const rejilla = rejillaDe(ajustes({ primerTiempo: 0.5 }), true);
    expect(ultimoCompas(rejilla, 8.5)).toBe(3);
    expect(ultimoCompas(rejilla, 8.6)).toBe(4);
    expect(ultimoCompas(rejilla, 0.2)).toBe(0);
  });
});

describe('bpmDesdeTap', () => {
  const pulsaciones = [0, 0.5, 1, 1.5];

  it('redondea a décimas', () => {
    expect(bpmDesdeTap({ pulsaciones: [0, 0.6511] }, 1)).toBe(92.2);
  });

  it('descuenta la velocidad con que suena la pista', () => {
    expect(bpmDesdeTap({ pulsaciones }, 0.8)).toBe(150);
  });

  it('no propone nada con una sola pulsación ni fuera del rango', () => {
    expect(bpmDesdeTap({ pulsaciones: [1] }, 1)).toBeUndefined();
    expect(bpmDesdeTap({ pulsaciones: [0, 0.05] }, 1)).toBeUndefined();
  });
});
