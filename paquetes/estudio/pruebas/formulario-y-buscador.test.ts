import { esquemaIngreso, esquemaRegistro } from '@rhymelab/contratos';
import { calcularClavesDeRima, type ClavesDeRima } from '@rhymelab/motor';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validarFormulario } from '../src/cuenta/formulario';
import type { FiltrosDeRima } from '../src/logica/sugerencias';
import { ConsultaDeRimas, type EstadoDeConsulta } from '../src/red/consulta-de-rimas';

describe('validarFormulario', () => {
  it('devuelve los datos cuando todo es válido', () => {
    const datos = { email: 'ana@prueba.test', contrasena: 'una-clave-larga' };
    expect(validarFormulario(esquemaIngreso, datos)).toEqual({ datos });
  });

  it('dice qué campo falla, con un solo mensaje por campo', () => {
    const leido = validarFormulario(esquemaRegistro, { nombre: '', email: 'x', contrasena: 'c' });
    expect(leido).toMatchObject({ general: '' });
    expect(Object.keys('campos' in leido ? leido.campos : {}).toSorted()).toEqual([
      'contrasena',
      'email',
      'nombre',
    ]);
  });
});

describe('ConsultaDeRimas', () => {
  const servidor = vi.fn<typeof fetch>();

  function clavesDe(palabra: string): ClavesDeRima {
    const claves = calcularClavesDeRima(palabra);
    if (claves === null) throw new Error('Sin claves');
    return claves;
  }

  const responder = (palabra: string) =>
    Promise.resolve(
      Response.json({
        sugerencias: [
          { palabra, idioma: 'espanol', silabas: 2, claveConsonante: clavesDe(palabra).claveConsonante },
        ],
      }),
    );

  const FILTROS: FiltrosDeRima = { tipo: 'consonante', idioma: 'espanol', silabas: null };
  let estado: EstadoDeConsulta;
  let consulta: ConsultaDeRimas;
  const palabras = () =>
    estado.fase === 'lista' ? estado.grupos.consonantes.map(({ palabra }) => palabra) : null;

  beforeEach(() => {
    vi.useFakeTimers();
    estado = { fase: 'inicio' };
    consulta = new ConsultaDeRimas((nuevo) => (estado = nuevo));
    vi.stubGlobal('fetch', servidor);
    servidor.mockReset();
    servidor.mockImplementation(() => responder('ágil'));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('muestra lo que responde el servidor', async () => {
    consulta.pedir(clavesDe('frágil'), FILTROS);
    expect(estado.fase).toBe('buscando');
    await vi.advanceTimersByTimeAsync(0);
    expect(palabras()).toEqual(['ágil']);
  });

  it('no repite una consulta que ya hizo', async () => {
    for (let vez = 0; vez < 2; vez += 1) {
      consulta.pedir(clavesDe('frágil'), FILTROS);
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(servidor).toHaveBeenCalledTimes(1);
    expect(palabras()).toEqual(['ágil']);
  });

  it('varios pedidos seguidos con espera hacen una sola consulta, la última', async () => {
    consulta.pedir(clavesDe('frágil'), FILTROS);
    await vi.advanceTimersByTimeAsync(0);
    consulta.pedirConEspera(clavesDe('frágil'), { ...FILTROS, silabas: 2 });
    consulta.pedirConEspera(clavesDe('frágil'), { ...FILTROS, silabas: 3 });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(servidor).toHaveBeenCalledTimes(2);
    expect(servidor.mock.lastCall?.[0]).toContain('silabas=3');
  });

  it('una respuesta atrasada no pisa la última búsqueda', async () => {
    let contestar: (respuesta: Response) => void = () => {};
    servidor.mockImplementationOnce(() => new Promise((resolver) => (contestar = resolver)));
    consulta.pedir(clavesDe('luna'), FILTROS);
    consulta.pedir(clavesDe('frágil'), FILTROS);
    await vi.advanceTimersByTimeAsync(0);
    contestar(await responder('cuna'));
    await vi.advanceTimersByTimeAsync(0);
    expect(palabras()).toEqual(['ágil']);
  });

  it('distingue la sesión terminada de otros errores, y se puede reintentar', async () => {
    const fallar = (status: number, codigo: string) => () =>
      Promise.resolve(Response.json({ error: { codigo, mensaje: 'No.' } }, { status }));
    servidor.mockImplementationOnce(fallar(401, 'sin_sesion'));
    consulta.pedir(clavesDe('frágil'), FILTROS);
    await vi.advanceTimersByTimeAsync(0);
    expect(estado.fase).toBe('sinSesion');

    servidor.mockImplementationOnce(fallar(500, 'error_interno'));
    consulta.pedir(clavesDe('frágil'), FILTROS);
    await vi.advanceTimersByTimeAsync(0);
    expect(estado.fase).toBe('error');

    consulta.pedir(clavesDe('frágil'), FILTROS);
    await vi.advanceTimersByTimeAsync(0);
    expect(palabras()).toEqual(['ágil']);
  });
});
