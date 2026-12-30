import { describe, expect, it } from 'vitest';
import type { BeatDeToma } from '../src/almacen/tipos';
import { motivoDelMicrofono } from '../src/logica/microfono';
import {
  latenciaTotal,
  leerPreferencias,
  PREFERENCIAS_INICIALES,
  type PreferenciasDeGrabacion,
} from '../src/logica/preferencias-de-grabacion';
import {
  compararBeats,
  describirBeat,
  formatearDuracion,
  nombreDeMezcla,
} from '../src/logica/tomas';
import { AJUSTES_DE_RITMO_INICIALES, type AjustesDeRitmo } from '../src/logica/transporte';

function beatCon(cambios: Partial<AjustesDeRitmo> = {}, pista: BeatDeToma['pista'] = null): BeatDeToma {
  return { pista, ajustes: { ...AJUSTES_DE_RITMO_INICIALES, ...cambios } };
}
const PISTA = { nombre: 'base.wav', duracion: 120 };

describe('beat de una toma frente al actual', () => {
  it.each<[cambios: Partial<AjustesDeRitmo>]>([
    [{ bpm: 91 }],
    [{ compas: { pulsos: 3, figura: 4 } }],
    [{ velocidad: 0.8 }],
    [{ tono: 2 }],
    [{ primerTiempo: 0.4 }],
    [{ loopActivo: true }],
  ])('sobre una pista, avisa si cambió %o', (cambios) => {
    expect(compararBeats(beatCon({}, PISTA), beatCon(cambios, PISTA))).toBe('otrosAjustes');
  });

  it('el loop solo cuenta si está activo', () => {
    const loop = { compasInicial: 4, compases: 8 };
    expect(compararBeats(beatCon({}, PISTA), beatCon({ loop }, PISTA))).toBe('igual');
    const conLoop = beatCon({ loopActivo: true }, PISTA);
    expect(compararBeats(conLoop, beatCon({ loopActivo: true, loop }, PISTA))).toBe('otrosAjustes');
  });

  it('en el beat sintetizado solo importan el BPM y el compás', () => {
    const actual = beatCon({ velocidad: 0.8, tono: 2, primerTiempo: 1, loopActivo: true });
    expect(compararBeats(beatCon(), actual)).toBe('igual');
    expect(compararBeats(beatCon(), beatCon({ bpm: 100 }))).toBe('otrosAjustes');
  });

  it('la misma pista leída en otro navegador puede durar unos milisegundos distinto', () => {
    const enOtro = { ...PISTA, duracion: PISTA.duracion + 0.05 };
    expect(compararBeats(beatCon({}, PISTA), beatCon({}, enOtro))).toBe('igual');
    const otra = { ...PISTA, duracion: PISTA.duracion + 0.5 };
    expect(compararBeats(beatCon({}, PISTA), beatCon({}, otra))).toBe('otraPista');
  });

  it('distingue otra pista, o el paso de pista a beat sintetizado', () => {
    const otra = { ...PISTA, duracion: 90 };
    expect(compararBeats(beatCon({}, PISTA), beatCon({}, otra))).toBe('otraPista');
    expect(compararBeats(beatCon({}, PISTA), beatCon())).toBe('otraPista');
    expect(compararBeats(beatCon(), beatCon({}, PISTA))).toBe('otraPista');
    expect(compararBeats(beatCon({}, PISTA), beatCon({}, { ...PISTA }))).toBe('igual');
  });

  it('se describe con lo que cambia cómo suena', () => {
    expect(describirBeat(beatCon())).toBe('Beat sintetizado, 90 BPM en 4/4');
    expect(describirBeat(beatCon({ bpm: 92.5, velocidad: 0.8, tono: -2 }, PISTA))).toBe(
      'base.wav, 92,5 BPM en 4/4, velocidad 80\u00a0%, tono -2',
    );
  });
});

describe('textos de una toma', () => {
  it.each([
    [0.4, '0:00'],
    [9.9, '0:09'],
    [75, '1:15'],
    [600, '10:00'],
  ])('%d segundos se muestran como %s', (segundos, esperado) => {
    expect(formatearDuracion(segundos)).toBe(esperado);
  });

  it('el archivo de la mezcla lleva el título, sin lo que un sistema de archivos rechaza', () => {
    const nombre = nombreDeMezcla('¿Qué/onda: "yo"?', '2026-12-29T18:05:09.000Z');
    expect(nombre).toMatch(/^¿Qué onda yo - 2026-12-\d\d \d\d-\d\d-09\.wav$/);
    expect(nombreDeMezcla('  ', '2026-12-29T18:05:09.000Z')).toMatch(/^Toma - /);
  });
});

describe('fallos del micrófono', () => {
  it.each([
    ['NotAllowedError', /permiso/i],
    ['NotFoundError', /no se encontró/i],
    ['NotReadableError', /otro programa/i],
    ['SecurityError', /https/i],
  ])('%s dice qué pasó y qué hacer', (nombre, esperado) => {
    expect(motivoDelMicrofono(new DOMException('', nombre))).toMatch(esperado);
  });

  it('un fallo desconocido también dice qué hacer', () => {
    expect(motivoDelMicrofono(new Error('raro'))).toMatch(/vuelve a intentarlo/i);
  });
});

describe('preferencias de grabación del dispositivo', () => {
  const GUARDADAS: PreferenciasDeGrabacion = {
    latenciaEstimada: 0.032,
    ajusteDeLatencia: -0.012,
    volumenDeVoz: 0.8,
    volumenDeBeat: 0.5,
    desfases: { a: 4, b: -2 },
  };

  it('se leen igual que se guardaron', () => {
    expect(leerPreferencias(structuredClone(GUARDADAS))).toEqual(GUARDADAS);
  });

  it.each([undefined, null, 'roto', []])('sin nada útil (%o) quedan las iniciales', (guardadas) => {
    expect(leerPreferencias(guardadas)).toEqual(PREFERENCIAS_INICIALES);
  });

  it('un valor dañado o fuera de rango no arrastra a los demás', () => {
    const danadas = {
      ...GUARDADAS,
      latenciaEstimada: 'x',
      ajusteDeLatencia: 9,
      volumenDeVoz: -1,
      desfases: { a: 4, b: 1.5, c: 'x' },
    };
    expect(leerPreferencias(danadas)).toEqual({
      latenciaEstimada: null,
      ajusteDeLatencia: 0,
      volumenDeVoz: 1,
      volumenDeBeat: 0.5,
      desfases: { a: 4 },
    });
  });

  it('la latencia total es la estimada más el ajuste', () => {
    expect(latenciaTotal(GUARDADAS)).toBeCloseTo(0.02, 12);
    expect(latenciaTotal({ ...GUARDADAS, latenciaEstimada: null })).toBeCloseTo(-0.012, 12);
  });
});
