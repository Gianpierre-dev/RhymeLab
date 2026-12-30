import { esquemaDatosDeSesion, LIMITES } from '@rhymelab/contratos';
import { describe, expect, it } from 'vitest';
import { sanearSesion } from '../src/almacen/sesion-admisible';
import type { DatosDeSesion } from '../src/almacen/tipos';
import { validarCon, VALIDADORES } from '../src/almacen/validacion';
import { CambiosPorSegundos } from '../src/entrenador/cambios';
import { calcularEstadisticas } from '../src/entrenador/estadisticas';
import { Rotacion, Rotaciones, unirBanco } from '../src/entrenador/rotacion';
import { SesionDeEntrenamiento } from '../src/entrenador/sesion';

const SESION: DatosDeSesion = {
  modo: 'palabras',
  intervalo: { unidad: 'segundos', cada: 10 },
  iniciadaEn: '2026-12-29T10:00:00.000Z',
  finalizadaEn: '2026-12-29T10:01:30.000Z',
  duracionSegundos: 90,
  estimulos: ['fuego', 'calle'],
};
const admiteElServidor = (sesion: DatosDeSesion) => validarCon(esquemaDatosDeSesion)(sesion).valido;

describe('sanearSesion', () => {
  it('una sesión correcta queda igual', () => {
    expect(sanearSesion(SESION)).toEqual(SESION);
  });

  it('si el reloj retrocedió, termina cuando empezó y no dura nada', () => {
    const saneada = sanearSesion({
      ...SESION,
      finalizadaEn: '2026-12-29T09:59:00.000Z',
      duracionSegundos: 0,
    });
    expect(saneada).toMatchObject({ finalizadaEn: SESION.iniciadaEn, duracionSegundos: 0 });
    expect(admiteElServidor(saneada)).toBe(true);
  });

  it('una duración que no corresponde a las fechas se calcula de nuevo', () => {
    const saneada = sanearSesion({ ...SESION, duracionSegundos: 4_000 });
    expect(saneada.duracionSegundos).toBe(90);
    expect(sanearSesion({ ...SESION, duracionSegundos: 80 }).duracionSegundos).toBe(80);
  });

  it('lo que pasa de los máximos del servidor se recorta', () => {
    const saneada = sanearSesion({
      ...SESION,
      intervalo: { unidad: 'compases', cada: 99_999 },
      finalizadaEn: '2027-02-28T10:00:00.000Z',
      duracionSegundos: 5_270_400,
      estimulos: Array.from({ length: 6_000 }, () => 'a'.repeat(100)),
    });
    expect(admiteElServidor(saneada)).toBe(true);
    expect(saneada.duracionSegundos).toBe(LIMITES.duracionDeSesion);
    expect(saneada.estimulos).toHaveLength(2_000);
  });

  it('lo guardado antes de esta corrección se sanea al leerlo y al enviarlo', () => {
    const leida = VALIDADORES.sesiones({ ...SESION, finalizadaEn: '2026-12-29T09:00:00.000Z' });
    expect(leida.valido && admiteElServidor(leida.datos)).toBe(true);
  });
});

describe('cerrar una sesión con el reloj atrasado', () => {
  it('guarda como fin el inicio', () => {
    const inicio = Date.parse(SESION.iniciadaEn);
    const sesion = new SesionDeEntrenamiento({
      modo: 'palabras',
      intervalo: SESION.intervalo,
      rotacion: new Rotacion(['a', 'b'], 1),
      programa: new CambiosPorSegundos(100, 10),
      iniciadaEn: inicio,
    });
    expect(sesion.terminar(105, inicio - 60_000)).toMatchObject({
      iniciadaEn: SESION.iniciadaEn,
      finalizadaEn: SESION.iniciadaEn,
      duracionSegundos: 0,
    });
  });
});

describe('rotación con estímulos propios', () => {
  const BASE = ['a', 'b', 'c', 'd', 'e'];

  function tomar(rotacion: Rotacion, cantidad: number): string[] {
    return Array.from({ length: cantidad }, () => {
      const estimulo = rotacion.ver(0);
      rotacion.avanzar(1);
      return estimulo;
    });
  }

  it('los propios se suman al banco, sin duplicar lo que solo cambia en mayúsculas o espacios', () => {
    expect(unirBanco(['Fuego', 'calle'], [' fuego ', 'barrio', 'Barrio'])).toEqual([
      'Fuego',
      'calle',
      'barrio',
    ]);
  });

  it('agregar uno a mitad de la vuelta no repite nada hasta agotar el banco', () => {
    for (let semilla = 0; semilla < 50; semilla += 1) {
      const rotacion = new Rotacion(BASE, semilla);
      const antes = tomar(rotacion, 3);
      rotacion.cambiarBanco([...BASE, 'mío']);
      const despues = tomar(rotacion, 3);
      expect([...antes, ...despues].toSorted()).toEqual([...BASE, 'mío'].toSorted());
    }
  });

  it('uno eliminado deja de salir, y lo ya mostrado no vuelve antes de tiempo', () => {
    for (let semilla = 0; semilla < 50; semilla += 1) {
      const rotacion = new Rotacion([...BASE, 'mío'], semilla);
      const antes = tomar(rotacion, 2);
      rotacion.cambiarBanco(BASE);
      const faltaban = BASE.filter((estimulo) => !antes.includes(estimulo));
      expect(tomar(rotacion, faltaban.length).toSorted()).toEqual(faltaban);
      expect(tomar(rotacion, BASE.length).toSorted()).toEqual(BASE);
    }
  });

  it('con el mismo banco no cambia lo que viene', () => {
    const rotacion = new Rotacion(BASE, 3);
    tomar(rotacion, 2);
    const previstos = Array.from({ length: 8 }, (_, i) => rotacion.ver(i));
    rotacion.cambiarBanco([...BASE]);
    expect(tomar(rotacion, 8)).toEqual(previstos);
  });

  it('si al cambiar el banco ya se mostró todo, la vuelta nueva no abre con el último', () => {
    for (let semilla = 0; semilla < 100; semilla += 1) {
      const rotacion = new Rotacion(['a', 'b', 'c'], semilla);
      const mostrados = tomar(rotacion, 2);
      rotacion.cambiarBanco(mostrados);
      expect(rotacion.ver(0)).not.toBe(mostrados.at(-1));
    }
  });

  it('Rotaciones suma los propios de cada modo y sigue por donde iba', () => {
    const rotaciones = new Rotaciones({ uno: BASE, dos: BASE }, () => 7);
    const antes = tomar(rotaciones.de('uno'), 3);
    const despues = tomar(rotaciones.de('uno', ['mío']), 3);
    expect([...antes, ...despues].toSorted()).toEqual([...BASE, 'mío'].toSorted());
    expect(tomar(rotaciones.de('dos'), 5).toSorted()).toEqual(BASE);
  });
});

describe('calcularEstadisticas', () => {
  const LIMA = 'America/Lima';
  const AHORA = new Date('2026-12-29T17:00:00.000Z');
  const el = (iniciadaEn: string, duracionSegundos = 60) => ({ iniciadaEn, duracionSegundos });

  it('sin sesiones, todo en cero', () => {
    expect(calcularEstadisticas([], AHORA, LIMA)).toEqual({
      sesiones: 0,
      minutos: 0,
      rachaActual: 0,
      mejorRacha: 0,
    });
  });

  it('cuenta sesiones, minutos completos entre todas, y rachas', () => {
    const sesiones = [
      el('2026-12-20T17:00:00.000Z', 50),
      el('2026-12-21T17:00:00.000Z', 50),
      el('2026-12-22T17:00:00.000Z', 50),
      el('2026-12-28T17:00:00.000Z', 50),
      el('2026-12-29T15:00:00.000Z', 50),
      el('2026-12-29T16:00:00.000Z', 45),
    ];
    expect(calcularEstadisticas(sesiones, AHORA, LIMA)).toEqual({
      sesiones: 6,
      minutos: 4,
      rachaActual: 2,
      mejorRacha: 3,
    });
  });

  it('la racha sigue viva hasta que termina el día, y después se corta', () => {
    const ayer = [el('2026-12-28T17:00:00.000Z')];
    expect(calcularEstadisticas(ayer, AHORA, LIMA).rachaActual).toBe(1);
    const anteayer = [el('2026-12-27T17:00:00.000Z')];
    expect(calcularEstadisticas(anteayer, AHORA, LIMA)).toMatchObject({ rachaActual: 0, mejorRacha: 1 });
  });

  it('el día es el de la zona: en Lima, las 04:59 UTC son del día anterior', () => {
    const sesiones = [el('2026-12-28T04:59:00.000Z'), el('2026-12-29T05:00:00.000Z')];
    expect(calcularEstadisticas(sesiones, AHORA, LIMA).mejorRacha).toBe(1);
    expect(calcularEstadisticas(sesiones, AHORA, 'UTC').mejorRacha).toBe(2);
  });

  it('el cambio de horario no corta la racha', () => {
    const sesiones = ['2026-03-28', '2026-03-29', '2026-03-30'].map((dia) => el(`${dia}T21:30:00.000Z`));
    const ahora = new Date('2026-03-30T21:40:00.000Z');
    expect(calcularEstadisticas(sesiones, ahora, 'Europe/Madrid').rachaActual).toBe(3);
  });
});
