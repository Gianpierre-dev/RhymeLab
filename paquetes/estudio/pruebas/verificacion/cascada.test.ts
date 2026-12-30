import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  bytesDe,
  LETRA,
  LETRA_ID,
  LIBRETA,
  LIBRETA_ID,
  PISTA,
  PISTA_ID,
  TOMA,
  TOMA_ID,
} from '../archivos-de-prueba';
import { ServidorFalso } from '../servidor-falso';
import { abrirNavegador, leerCrudas, respaldar, type Navegador } from './navegador';

let servidor: ServidorFalso;
let uno: Navegador;
let otro: Navegador;

/** Bytes de la toma, esté donde esté en la base: también si solo queda en una fila sin mostrar. */
async function audioQueQueda({ nombre }: Navegador): Promise<number[]> {
  for (const fila of (await leerCrudas(nombre, 'tomas')) as { datos?: { audio?: Blob } }[]) {
    if (fila.datos?.audio instanceof Blob) return bytesDe(fila.datos.audio);
  }
  return [];
}

beforeEach(async () => {
  servidor = new ServidorFalso();
  uno = await abrirNavegador(servidor);
  otro = await abrirNavegador(servidor);
  await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await uno.almacen.letras.guardar(LETRA_ID, LETRA);
  await uno.sincronizar();
  await otro.sincronizar();
});

describe('una toma que solo existe aquí y su letra se borra en otro dispositivo', () => {
  it('sin respaldar todavía: el audio no se destruye', async () => {
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await otro.almacen.letras.borrar(LETRA_ID);
    await otro.sincronizar();
    await uno.sincronizar();
    expect(await audioQueQueda(uno)).toEqual([82, 73, 70]);
  });

  it('respaldada pero sin registrar en el servidor: tampoco', async () => {
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await otro.almacen.letras.borrar(LETRA_ID);
    await otro.sincronizar();
    await respaldar(servidor, uno, 'tomas', TOMA_ID);
    await uno.sincronizar();
    expect(await audioQueQueda(uno)).toEqual([82, 73, 70]);
  });

  it('si lo que se borró fue la libreta: tampoco', async () => {
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await otro.almacen.libretas.borrar(LIBRETA_ID);
    await otro.sincronizar();
    await uno.sincronizar();
    expect(await audioQueQueda(uno)).toEqual([82, 73, 70]);
  });

  it('control: si además se editó la letra aquí, la toma sobrevive', async () => {
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await uno.almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, texto: 'otra' }));
    await otro.almacen.letras.borrar(LETRA_ID);
    await otro.sincronizar();
    await uno.sincronizar();
    expect(await audioQueQueda(uno)).toEqual([82, 73, 70]);
  });
});

describe('borrados', () => {
  it('borrar la libreta borra letras y tomas aquí y allá, y no deja pendientes', async () => {
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await respaldar(servidor, uno, 'tomas', TOMA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    await uno.almacen.libretas.borrar(LIBRETA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    for (const { almacen } of [uno, otro]) {
      expect(await almacen.libretas.listar()).toEqual([]);
      expect(await almacen.letras.listar()).toEqual([]);
      expect(await almacen.tomas.listar()).toEqual([]);
      expect(await almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
    }
    expect(servidor.archivos.size).toBe(0);
  });

  it('borrar una pista usada por una toma conserva la toma', async () => {
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await respaldar(servidor, uno, 'pistas', PISTA_ID);
    await respaldar(servidor, uno, 'tomas', TOMA_ID);
    await uno.sincronizar();
    await uno.almacen.pistas.borrar(PISTA_ID);
    await uno.sincronizar();
    expect(servidor.datosDe('tomas', TOMA_ID)).toMatchObject({ beat: { pista: { nombre: 'beat.wav' } } });
    expect(await uno.almacen.tomas.listar()).toHaveLength(1);
  });

  it('libreta borrada allá con una letra editada aquí: vuelven las dos', async () => {
    await uno.almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, texto: 'editada aquí' }));
    await otro.almacen.libretas.borrar(LIBRETA_ID);
    await otro.sincronizar();
    await uno.sincronizar();
    await uno.sincronizar();
    expect(servidor.textos()).toEqual(['editada aquí']);
    expect(servidor.datosDe('libretas', LIBRETA_ID)).toEqual(LIBRETA);
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });
});
