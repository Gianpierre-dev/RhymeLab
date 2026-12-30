import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ESPERA_MAXIMA_TRAS_GUARDAR,
  ESPERA_TRAS_GUARDAR,
  PAUSA_ENTRE_VISITAS,
  PERIODO,
  PRIMER_REINTENTO,
  Programador,
  REINTENTO_MAXIMO,
  type EstadoDeCiclo,
  type Falla,
} from '../src/sincronizacion/programador';

function preparar() {
  const estados: EstadoDeCiclo[] = [];
  const entorno = { conexion: true, visible: true };
  const ejecutar = vi.fn(() => Promise.resolve());
  const programador = new Programador({
    ejecutar,
    clasificar: (error) => error as Falla,
    alCambiar: (estado) => estados.push(estado),
    hayConexion: () => entorno.conexion,
    estaVisible: () => entorno.visible,
    // Sin variación: las esperas son exactas.
    azar: () => 0.5,
  });
  const fallar = (falla: Falla) => ejecutar.mockImplementation(() => Promise.reject(falla as unknown as Error));
  return { programador, ejecutar, estados, entorno, fallar, fase: () => estados.at(-1)?.fase };
}

const pasar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('Programador', () => {
  it('ejecuta al pedirlo y luego una vez por periodo', async () => {
    const { programador, ejecutar, estados } = preparar();
    programador.pedir('ahora');
    await pasar(0);
    expect(estados).toEqual([{ fase: 'sincronizando' }, { fase: 'sincronizado' }]);
    await pasar(PERIODO - 1);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    await pasar(1);
    expect(ejecutar).toHaveBeenCalledTimes(2);
  });

  it('tras un guardado espera, y varios seguidos cuentan como uno', async () => {
    const { programador, ejecutar } = preparar();
    for (let i = 0; i < 3; i += 1) {
      programador.pedir('guardado');
      await pasar(ESPERA_TRAS_GUARDAR - 1);
    }
    expect(ejecutar).not.toHaveBeenCalled();
    await pasar(1);
    expect(ejecutar).toHaveBeenCalledTimes(1);
  });

  it('si los guardados no paran, no espera más del máximo', async () => {
    const { programador, ejecutar } = preparar();
    for (let ms = 0; ms < ESPERA_MAXIMA_TRAS_GUARDAR; ms += 1_000) {
      programador.pedir('guardado');
      await pasar(1_000);
    }
    expect(ejecutar).toHaveBeenCalledTimes(1);
  });

  it('nunca corren dos a la vez: lo pedido mientras tanto espera su turno', async () => {
    const { programador, ejecutar } = preparar();
    let terminar = () => {};
    ejecutar.mockImplementationOnce(() => new Promise<void>((cumplir) => (terminar = cumplir)));
    programador.pedir('ahora');
    programador.pedir('ahora');
    programador.pedir('guardado');
    await pasar(ESPERA_TRAS_GUARDAR);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    terminar();
    await pasar(ESPERA_TRAS_GUARDAR);
    expect(ejecutar).toHaveBeenCalledTimes(2);
  });

  it('ante fallos seguidos espera cada vez más, con tope', async () => {
    const { programador, ejecutar, fallar, fase } = preparar();
    fallar({ fase: 'error', motivo: 'Falló' });
    programador.pedir('ahora');
    await pasar(0);
    expect(fase()).toBe('error');
    for (const espera of [PRIMER_REINTENTO, PRIMER_REINTENTO * 2, PRIMER_REINTENTO * 4]) {
      const previas = ejecutar.mock.calls.length;
      // Guardar no adelanta el reintento.
      programador.pedir('guardado');
      await pasar(espera - 1);
      expect(ejecutar).toHaveBeenCalledTimes(previas);
      await pasar(1);
      expect(ejecutar).toHaveBeenCalledTimes(previas + 1);
    }
    await pasar(REINTENTO_MAXIMO * 4);
    const previas = ejecutar.mock.calls.length;
    await pasar(REINTENTO_MAXIMO);
    expect(ejecutar).toHaveBeenCalledTimes(previas + 1);
  });

  it('respeta la espera que pide el servidor, aunque se pida ahora', async () => {
    const { programador, ejecutar, fallar } = preparar();
    fallar({ fase: 'error', motivo: 'Espera', esperaMs: 60_000 });
    programador.pedir('ahora');
    await pasar(0);
    programador.pedir('ahora');
    await pasar(59_999);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    await pasar(1);
    expect(ejecutar).toHaveBeenCalledTimes(2);
  });

  it('sin sesión se detiene hasta que se pida de nuevo', async () => {
    const { programador, ejecutar, fallar, fase } = preparar();
    fallar({ fase: 'sinSesion' });
    programador.pedir('ahora');
    await pasar(0);
    expect(fase()).toBe('sinSesion');
    programador.pedir('guardado');
    programador.pedir('pestana');
    await pasar(PERIODO * 10);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    ejecutar.mockImplementation(() => Promise.resolve());
    programador.pedir('ahora');
    await pasar(0);
    expect(fase()).toBe('sincronizado');
  });

  it('sin conexión no llama al servidor; al volver, empieza de inmediato', async () => {
    const { programador, ejecutar, entorno, fase } = preparar();
    entorno.conexion = false;
    programador.pedir('ahora');
    await pasar(PERIODO * 3);
    expect(ejecutar).not.toHaveBeenCalled();
    expect(fase()).toBe('sinConexion');
    entorno.conexion = true;
    programador.pedir('ahora');
    await pasar(0);
    expect(fase()).toBe('sincronizado');
  });

  it('con la pestaña oculta no repite, salvo que haya algo guardado', async () => {
    const { programador, ejecutar, entorno } = preparar();
    programador.pedir('ahora');
    await pasar(0);
    entorno.visible = false;
    await pasar(PERIODO * 5);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    programador.pedir('guardado');
    await pasar(ESPERA_TRAS_GUARDAR);
    expect(ejecutar).toHaveBeenCalledTimes(2);
    entorno.visible = true;
    await pasar(PAUSA_ENTRE_VISITAS);
    programador.pedir('pestana');
    await pasar(0);
    expect(ejecutar).toHaveBeenCalledTimes(3);
  });

  it('ir y volver a la pestaña muy seguido no repite', async () => {
    const { programador, ejecutar } = preparar();
    programador.pedir('ahora');
    await pasar(0);
    programador.pedir('pestana');
    await pasar(PAUSA_ENTRE_VISITAS - 1);
    expect(ejecutar).toHaveBeenCalledTimes(1);
  });

  it('las vueltas periódicas no se anuncian', async () => {
    const { programador, estados } = preparar();
    programador.pedir('ahora');
    await pasar(PERIODO * 3);
    expect(estados.filter(({ fase }) => fase === 'sincronizando')).toHaveLength(1);
  });

  it('detener cancela lo programado', async () => {
    const { programador, ejecutar } = preparar();
    programador.pedir('guardado');
    programador.detener();
    await pasar(PERIODO * 2);
    expect(ejecutar).not.toHaveBeenCalled();
  });
});
