import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuardadoConEspera, type EstadoDeGuardado } from '../src/almacen/guardado';

const ESPERA = 600;
const ESPERA_MAXIMA = 3000;

function preparar(escribir: (valor: string) => Promise<void> = () => Promise.resolve()) {
  const escritos: string[] = [];
  const estados: EstadoDeGuardado[] = [];
  const guardado = new GuardadoConEspera<string>({
    espera: ESPERA,
    esperaMaxima: ESPERA_MAXIMA,
    escribir: async (valor) => {
      await escribir(valor);
      escritos.push(valor);
    },
    alCambiar: (estado) => estados.push(estado),
  });
  return { guardado, escritos, estados, fases: () => estados.map(({ fase }) => fase) };
}

/** Escritura que termina cuando la prueba lo decide. */
function escrituraLenta() {
  const terminar: (() => void)[] = [];
  const escribir = () => new Promise<void>((cumplir) => terminar.push(cumplir));
  return { terminar, escribir };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('GuardadoConEspera', () => {
  it('no escribe hasta que pasa la espera, y luego una sola vez', async () => {
    const { guardado, escritos } = preparar();
    guardado.anotar('letra', () => 'a');
    await vi.advanceTimersByTimeAsync(ESPERA - 1);
    expect(escritos).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(escritos).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(ESPERA * 10);
    expect(escritos).toEqual(['a']);
  });

  it('cada pulsación reinicia la espera y solo se escribe la última', async () => {
    const { guardado, escritos } = preparar();
    for (const valor of ['a', 'ab', 'abc']) {
      guardado.anotar('letra', () => valor);
      await vi.advanceTimersByTimeAsync(ESPERA - 100);
    }
    expect(escritos).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(escritos).toEqual(['abc']);
  });

  it('no arma el valor hasta el momento de escribirlo', async () => {
    const { guardado } = preparar();
    const crear = vi.fn(() => 'a');
    guardado.anotar('letra', crear);
    expect(crear).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(ESPERA);
    expect(crear).toHaveBeenCalledTimes(1);
  });

  it('escribiendo sin pausas, guarda al menos cada espera máxima', async () => {
    const { guardado, escritos } = preparar();
    for (let i = 0; i < 40; i += 1) {
      guardado.anotar('letra', () => `${i}`);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(escritos).toEqual(['29']);
  });

  it('claves distintas no se pisan', async () => {
    const { guardado, escritos } = preparar();
    guardado.anotar('letra', () => 'letra');
    guardado.anotar('ajustes', () => 'ajustes');
    await vi.advanceTimersByTimeAsync(ESPERA);
    expect(escritos).toEqual(['letra', 'ajustes']);
  });

  it('vaciar escribe de inmediato y espera a terminar', async () => {
    const { guardado, escritos } = preparar();
    guardado.anotar('letra', () => 'a');
    await guardado.vaciar();
    expect(escritos).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(ESPERA * 2);
    expect(escritos).toEqual(['a']);
  });

  it('un cambio que llega durante una escritura no se pierde ni se adelanta a ella', async () => {
    const { terminar, escribir } = escrituraLenta();
    const { guardado, escritos, estados } = preparar(escribir);
    guardado.anotar('letra', () => 'a');
    await vi.advanceTimersByTimeAsync(ESPERA);
    guardado.anotar('letra', () => 'ab');
    await vi.advanceTimersByTimeAsync(ESPERA);
    expect(terminar).toHaveLength(1);
    expect(guardado.pendientes).toEqual(['ab']);

    terminar[0]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(estados.at(-1)?.fase).toBe('guardando');
    terminar[1]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(escritos).toEqual(['a', 'ab']);
    expect(guardado.pendientes).toEqual([]);
    expect(estados.at(-1)?.fase).toBe('guardado');
  });

  it('lo que se está escribiendo sigue pendiente hasta que termina', async () => {
    const { terminar, escribir } = escrituraLenta();
    const { guardado } = preparar(escribir);
    guardado.anotar('letra', () => 'a');
    await vi.advanceTimersByTimeAsync(ESPERA);
    expect(guardado.pendientes).toEqual(['a']);
    terminar[0]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(guardado.pendientes).toEqual([]);
  });

  it('avisa guardando y guardado una vez por tanda', async () => {
    const { guardado, fases } = preparar();
    guardado.anotar('letra', () => 'a');
    guardado.anotar('letra', () => 'ab');
    await vi.advanceTimersByTimeAsync(ESPERA);
    expect(fases()).toEqual(['guardando', 'guardado']);
  });

  it('un fallo da su motivo, conserva el cambio y no frena a los demás', async () => {
    const { guardado, escritos, estados } = preparar((valor) =>
      valor === 'mala' ? Promise.reject(new Error('Sin espacio')) : Promise.resolve(),
    );
    guardado.anotar('letra', () => 'mala');
    guardado.anotar('ajustes', () => 'ajustes');
    await vi.advanceTimersByTimeAsync(ESPERA);
    expect(escritos).toEqual(['ajustes']);
    expect(guardado.pendientes).toEqual(['mala']);
    expect(estados.at(-1)).toEqual({ fase: 'error', motivo: 'Sin espacio' });
  });

  it('tras un fallo, vaciar reintenta y vuelve a guardado', async () => {
    let falla = true;
    const { guardado, escritos, estados } = preparar(() =>
      falla ? Promise.reject(new Error('Sin espacio')) : Promise.resolve(),
    );
    guardado.anotar('letra', () => 'a');
    await vi.advanceTimersByTimeAsync(ESPERA);
    falla = false;
    await guardado.vaciar();
    expect(escritos).toEqual(['a']);
    expect(estados.at(-1)).toEqual({ fase: 'guardado' });
  });
});

describe('GuardadoConEspera en exclusiva', () => {
  it('escribe lo pendiente, corre la tarea y nada se escribe hasta que termina', async () => {
    const { guardado, escritos } = preparar();
    guardado.anotar('letra', () => 'antes');
    let terminar = () => {};
    const tarea = guardado.enExclusiva(async () => {
      escritos.push('tarea');
      await new Promise<void>((cumplir) => (terminar = cumplir));
      return 7;
    });
    await vi.advanceTimersByTimeAsync(0);
    guardado.anotar('letra', () => 'durante');
    await vi.advanceTimersByTimeAsync(ESPERA_MAXIMA);
    expect(escritos).toEqual(['antes', 'tarea']);
    expect(guardado.tienePendiente('letra')).toBe(true);
    terminar();
    expect(await tarea).toBe(7);
    await vi.advanceTimersByTimeAsync(0);
    expect(escritos).toEqual(['antes', 'tarea', 'durante']);
    expect(guardado.tienePendiente('letra')).toBe(false);
  });

  it('si la tarea falla lo informa, y se sigue guardando', async () => {
    const { guardado, escritos } = preparar();
    const fallida = expect(
      guardado.enExclusiva(() => Promise.reject(new Error('Falló'))),
    ).rejects.toThrow('Falló');
    await vi.advanceTimersByTimeAsync(0);
    await fallida;
    guardado.anotar('letra', () => 'a');
    await vi.advanceTimersByTimeAsync(ESPERA);
    expect(escritos).toEqual(['a']);
  });

  it('lo descartado no se escribe', async () => {
    const { guardado, escritos, fases } = preparar();
    guardado.anotar('letra', () => 'a');
    guardado.descartar('letra');
    await vi.advanceTimersByTimeAsync(ESPERA);
    expect(escritos).toEqual([]);
    expect(fases()).toEqual(['guardando', 'guardado']);
  });
});
