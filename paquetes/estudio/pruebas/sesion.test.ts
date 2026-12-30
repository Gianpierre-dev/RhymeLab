import { describe, expect, it } from 'vitest';
import { VALIDADORES } from '../src/almacen/validacion';
import { CambiosPorSegundos } from '../src/entrenador/cambios';
import { Rotacion } from '../src/entrenador/rotacion';
import { SesionDeEntrenamiento } from '../src/entrenador/sesion';

const BANCO = ['a', 'b', 'c', 'd', 'e', 'f'];
const INICIO = Date.parse('2026-12-29T10:00:00.000Z');
const FIN = Date.parse('2026-12-29T10:00:25.400Z');

function preparar(rotacion = new Rotacion(BANCO, 5)) {
  const orden = BANCO.map((_, i) => rotacion.ver(i));
  const sesion = new SesionDeEntrenamiento({
    modo: 'palabras',
    intervalo: { unidad: 'segundos', cada: 10 },
    rotacion,
    programa: new CambiosPorSegundos(100, 10),
    iniciadaEn: INICIO,
  });
  return { rotacion, orden, sesion };
}

describe('SesionDeEntrenamiento', () => {
  it('muestra el estímulo vigente, el siguiente y lo que falta', () => {
    const { sesion, orden } = preparar();
    expect(sesion.mirar(112)).toEqual({
      estimulo: orden[1],
      siguiente: orden[2],
      cambio: { indice: 1, tiempo: 110 },
      faltan: 8,
    });
  });

  it('antes del primer cambio solo se ve el siguiente', () => {
    const { sesion, orden } = preparar();
    expect(sesion.mirar(99)).toEqual({
      estimulo: null,
      siguiente: orden[0],
      cambio: null,
      faltan: null,
    });
  });

  it('registra modo, intervalo, fechas, duración y solo los estímulos mostrados', () => {
    const { sesion, orden } = preparar();
    const registro = sesion.registro(125, FIN);
    expect(registro).toEqual({
      modo: 'palabras',
      intervalo: { unidad: 'segundos', cada: 10 },
      iniciadaEn: '2026-12-29T10:00:00.000Z',
      finalizadaEn: '2026-12-29T10:00:25.400Z',
      duracionSegundos: 25,
      estimulos: orden.slice(0, 3),
    });
    expect(VALIDADORES.sesiones(registro).valido).toBe(true);
  });

  it('una sesión sin estímulos mostrados no deja registro ni gasta el banco', () => {
    const { sesion, rotacion, orden } = preparar();
    expect(sesion.terminar(99, FIN)).toBeNull();
    expect(rotacion.ver(0)).toBe(orden[0]);
  });

  it('la sesión siguiente empieza por lo que no se mostró en esta', () => {
    const { sesion, rotacion, orden } = preparar();
    expect(sesion.terminar(125, FIN)?.estimulos).toEqual(orden.slice(0, 3));
    expect(preparar(rotacion).sesion.mirar(100).estimulo).toBe(orden[3]);
  });
});
