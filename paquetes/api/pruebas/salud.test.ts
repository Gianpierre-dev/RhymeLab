import { describe, expect, it, vi } from 'vitest';
import { crearEntorno } from './ayudas';

describe('chequeo de salud', () => {
  it('responde sin sesión cuando la base contesta, y no se guarda en caché', async () => {
    const entorno = await crearEntorno();
    const respuesta = await entorno.pedir('/salud');
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ estado: 'ok' });
    expect(respuesta.headers.get('cache-control')).toBe('no-store');
    await entorno.cerrar();
  });

  it('responde 503 cuando la base no contesta, sin dar detalles', async () => {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const entorno = await crearEntorno();
    await entorno.cerrar();
    const respuesta = await entorno.pedir('/salud');
    espia.mockRestore();
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ estado: 'sin_base_de_datos' });
    expect(respuesta.headers.get('cache-control')).toBe('no-store');
  });

  it('no existe con otro método', async () => {
    const entorno = await crearEntorno();
    expect((await entorno.pedir('/salud', { metodo: 'POST' })).status).toBe(404);
    await entorno.cerrar();
  });
});
