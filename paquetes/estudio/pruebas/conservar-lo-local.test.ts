import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { aplicarORecuperar, type Escritura } from '../src/almacen/escrituras';
import { bytesDe, LETRA, LETRA_ID, LIBRETA, LIBRETA_ID, PISTA_ID, TOMA, TOMA_ID } from './archivos-de-prueba';
import { ServidorFalso } from './servidor-falso';
import { abrirNavegador, respaldar, type Navegador } from './verificacion/navegador';

const OTRA_TOMA_ID = '88888888-8888-4888-8888-888888888888';

let servidor: ServidorFalso;
let uno: Navegador;
let otro: Navegador;

beforeEach(async () => {
  servidor = new ServidorFalso();
  uno = await abrirNavegador(servidor);
  otro = await abrirNavegador(servidor);
  await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await uno.almacen.letras.guardar(LETRA_ID, LETRA);
  await uno.sincronizar();
  await otro.sincronizar();
});

describe('una letra borrada en otro dispositivo con tomas que solo están aquí', () => {
  /** Una toma ya registrada y otra que solo existe aquí. */
  async function grabar(): Promise<void> {
    await uno.almacen.tomas.guardar(OTRA_TOMA_ID, TOMA);
    await respaldar(servidor, uno, 'tomas', OTRA_TOMA_ID);
    await uno.sincronizar();
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    uno.novedades.length = 0;
  }

  it.each(['letras', 'libretas'] as const)(
    'si se borraron las %s, vuelven con esa toma, y se avisa',
    async (recurso) => {
      await grabar();
      await otro.sincronizar();
      await otro.almacen[recurso].borrar(recurso === 'letras' ? LETRA_ID : LIBRETA_ID);
      await otro.sincronizar();
      await uno.sincronizar();

      expect((await uno.almacen.tomas.listar()).map(({ id }) => id)).toEqual([TOMA_ID]);
      const deLaLetra = uno.novedades.filter((novedad) => novedad.recurso === 'letras');
      expect(deLaLetra).toMatchObject([{ id: LETRA_ID, conservada: true, datos: LETRA }]);

      await respaldar(servidor, uno, 'tomas', TOMA_ID);
      await uno.sincronizar();
      expect(servidor.datosDe('libretas', LIBRETA_ID)).toEqual(LIBRETA);
      expect(servidor.textos()).toEqual([LETRA.texto]);
      expect(servidor.datosDe('tomas', TOMA_ID)).toMatchObject({ letraId: LETRA_ID });
      expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });

      await otro.sincronizar();
      expect(await otro.almacen.letras.listar()).toHaveLength(1);
      expect((await otro.almacen.tomas.listar()).map(({ id }) => id)).toEqual([TOMA_ID]);
    },
  );

  it('una toma corregida aquí, con su audio, también la conserva y vuelve a respaldarse', async () => {
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await respaldar(servidor, uno, 'tomas', TOMA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    await otro.almacen.letras.borrar(LETRA_ID);
    await otro.sincronizar();
    await uno.almacen.tomas.modificar(TOMA_ID, (datos) => ({ ...datos, latencia: 0.1 }));
    await uno.sincronizar();
    const toma = await uno.almacen.tomas.leer(TOMA_ID);
    expect(toma?.datos.latencia).toBe(0.1);
    expect(await bytesDe(toma?.datos.audio)).toEqual([82, 73, 70]);
    await respaldar(servidor, uno, 'tomas', TOMA_ID);
    await uno.sincronizar();
    expect(servidor.datosDe('tomas', TOMA_ID)).toMatchObject({ latencia: 0.1 });
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('si todas estaban registradas, se borra con ellas', async () => {
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await respaldar(servidor, uno, 'tomas', TOMA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    await otro.almacen.letras.borrar(LETRA_ID);
    await otro.sincronizar();
    await uno.sincronizar();
    expect(await uno.almacen.letras.listar()).toEqual([]);
    expect(await uno.almacen.tomas.listar()).toEqual([]);
  });
});

it('una letra borrada y vuelta a guardar mientras su borrado choca queda en una copia', async () => {
  servidor.escribir('letras', LETRA_ID, { ...LETRA, texto: 'de otro' });
  await uno.almacen.letras.borrar(LETRA_ID);
  servidor.alAtender = async () => {
    servidor.alAtender = () => Promise.resolve();
    await uno.almacen.letras.guardar(LETRA_ID, { ...LETRA, texto: 'lo último de aquí' });
  };
  await uno.sincronizar();
  await uno.sincronizar();
  expect(servidor.textos()).toEqual(['de otro', 'lo último de aquí']);
});

describe('escribir en algo que ya no está', () => {
  const contenido = { texto: 'recién escrito', rimasManuales: [], acentosForzados: [] };
  const deLetra: Escritura = { recurso: 'letras', id: LETRA_ID, contenido };
  const lugar = { letra: { libretaId: LIBRETA_ID, titulo: 'Mía' }, libreta: { nombre: 'Barras' } };

  it('lo normal es escribirlo', async () => {
    expect(await aplicarORecuperar(uno.almacen, deLetra, lugar)).toBe('guardada');
    expect((await uno.almacen.letras.leer(LETRA_ID))?.datos).toEqual({ ...LETRA, ...contenido });
  });

  it('la letra que se borró en otra pestaña vuelve, con su libreta', async () => {
    await uno.almacen.libretas.borrar(LIBRETA_ID);
    expect(await aplicarORecuperar(uno.almacen, deLetra, lugar)).toBe('recuperada');
    expect((await uno.almacen.letras.leer(LETRA_ID))?.datos).toEqual({
      ...contenido,
      titulo: 'Mía',
      libretaId: LIBRETA_ID,
      copiaDe: null,
    });
    expect((await uno.almacen.libretas.leer(LIBRETA_ID))?.datos.nombre).toBe('Barras');
  });

  it('la libreta también, con sus pronunciaciones', async () => {
    await uno.almacen.libretas.borrar(LIBRETA_ID);
    const escritura: Escritura = { recurso: 'libretas', id: LIBRETA_ID, pronunciaciones: [] };
    await expect(aplicarORecuperar(uno.almacen, escritura, {})).rejects.toThrow('Ya no existe');
    expect(await aplicarORecuperar(uno.almacen, escritura, lugar)).toBe('recuperada');
    expect(await uno.almacen.libretas.listar()).toHaveLength(1);
  });

  it('sin saber dónde iba, es un error y no un silencio', async () => {
    await uno.almacen.letras.borrar(LETRA_ID);
    await expect(aplicarORecuperar(uno.almacen, deLetra, {})).rejects.toThrow('Ya no existe');
    const rejilla = { bpm: 90, compas: { pulsos: 4, figura: 4 }, primerTiempo: 0 } as const;
    await expect(
      aplicarORecuperar(uno.almacen, { recurso: 'pistas', id: PISTA_ID, rejilla }, lugar),
    ).rejects.toThrow('Ya no existe');
  });

  it('sin copia local, también', async () => {
    await expect(aplicarORecuperar(null, deLetra, lugar)).rejects.toThrow(
      'La copia local no está disponible.',
    );
  });
});
