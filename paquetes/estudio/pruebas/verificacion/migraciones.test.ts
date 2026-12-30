import 'fake-indexeddb/auto';
import { ID_DE_AJUSTES } from '@rhymelab/contratos';
import { describe, expect, it } from 'vitest';
import { abrirBase, MIGRACIONES } from '../../src/almacen/base';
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
import { abrirNavegador, leerCrudas, ponerCruda, terminar } from './navegador';

const SESION_ID = '88888888-8888-4888-8888-888888888888';
const OTRA_LETRA_ID = '44444444-4444-4444-8444-444444444444';
const ESTIMULO_ID = '66666666-6666-4666-8666-666666666666';
const MARCAS = { version: 0, pendiente: true, eliminado: false, actualizadoEn: '2026-11-01T10:00:00.000Z' };
const LETRA_CON_MARCAS = {
  ...LETRA,
  rimasManuales: [
    [
      { inicio: 0, fin: 5 },
      { inicio: 6, fin: 12 },
    ],
  ],
  acentosForzados: [{ inicio: 0, fin: 5, tonica: 1 }],
};
const AJUSTES = { perfil: 'caribeno', tolerancia: 'flexible', alcanceVersos: 8 };
// Como se guardaba antes del saneado: el reloj retrocedió y terminó antes de empezar.
const SESION_ANTIGUA = {
  modo: 'palabras',
  intervalo: { unidad: 'compases', cada: 4 },
  iniciadaEn: '2026-11-01T10:05:00.000Z',
  finalizadaEn: '2026-11-01T10:00:00.000Z',
  duracionSegundos: 90,
  estimulos: ['calle', 'fuego'],
};

/** Una base con todo lo que admitía esa versión, con la letra ya congelada para enviar. */
async function crearEnVersion(version: number, nombre: string): Promise<IDBDatabase> {
  const base = await abrirBase(nombre, MIGRACIONES.slice(0, version));
  const { archivo, bpm, compas, primerTiempo } = PISTA;
  const filas: [string, string, unknown][] = [
    ['libretas', LIBRETA_ID, LIBRETA],
    ['letras', LETRA_ID, LETRA_CON_MARCAS],
    ['ajustes', ID_DE_AJUSTES, AJUSTES],
    ['pistas', PISTA_ID, { nombre: PISTA.nombre, archivo, bpm, compas, primerTiempo }],
    ['sesiones', SESION_ID, SESION_ANTIGUA],
    ...(version >= 2 ? [['tomas', TOMA_ID, TOMA] as [string, string, unknown]] : []),
    ...(version >= 3 ? [['estimulos', ESTIMULO_ID, { modo: 'palabras', texto: 'callejón' }] as [string, string, unknown]] : []),
  ];
  const transaccion = base.transaction([...base.objectStoreNames], 'readwrite');
  for (const [tienda, id, datos] of filas) {
    transaccion.objectStore(tienda).put({ ...MARCAS, id, datos });
    const idCambio = crypto.randomUUID();
    const envio =
      tienda === 'letras'
        ? { idCambio, id, versionConocida: 0, eliminado: false, datos: { ...LETRA, texto: 'congelada' } }
        : null;
    transaccion.objectStore('cambios').add({ idCambio, recurso: tienda, id, envio });
    // Lo que se escribió después de congelarla.
    if (envio !== null) {
      transaccion.objectStore('cambios').add({ idCambio: crypto.randomUUID(), recurso: tienda, id, envio: null });
    }
  }
  // Una letra ya eliminada, sin datos.
  transaccion.objectStore('letras').put({ ...MARCAS, id: OTRA_LETRA_ID, eliminado: true });
  transaccion.objectStore('dispositivo').put({ letraAbierta: LETRA_ID, pistaAbierta: PISTA_ID }, 'estado');
  await terminar(transaccion);
  return base;
}

describe.each([1, 2, 3])('desde la versión %i del esquema', (version) => {
  it('conserva todo y lo sube', async () => {
    const nombre = crypto.randomUUID();
    (await crearEnVersion(version, nombre)).close();
    const servidor = new ServidorFalso();
    const { almacen, sincronizar, danos } = await abrirNavegador(servidor, nombre);

    expect((await almacen.libretas.leer(LIBRETA_ID))?.datos).toEqual(LIBRETA);
    expect((await almacen.letras.listar()).map(({ datos }) => datos)).toEqual([LETRA_CON_MARCAS]);
    expect((await almacen.ajustes.leer(ID_DE_AJUSTES))?.datos).toEqual(AJUSTES);
    const pista = await almacen.pistas.leer(PISTA_ID);
    expect(pista?.datos.bpm).toBe(93.5);
    expect(await bytesDe(pista?.datos.archivo)).toEqual([1, 2, 3, 250]);
    expect((await almacen.sesiones.leer(SESION_ID))?.datos.estimulos).toEqual(['calle', 'fuego']);
    if (version >= 2) {
      expect(await bytesDe((await almacen.tomas.leer(TOMA_ID))?.datos.audio)).toEqual([82, 73, 70]);
    }
    expect(await almacen.leerDispositivo()).toEqual({ letraAbierta: LETRA_ID, pistaAbierta: PISTA_ID });
    expect(danos).toEqual([]);

    await sincronizar();
    expect(servidor.datosDe('letras', LETRA_ID)).toEqual(LETRA_CON_MARCAS);
    expect(servidor.datosDe('sesiones', SESION_ID)).toMatchObject({ estimulos: ['calle', 'fuego'] });
    expect(servidor.datosDe('ajustes', ID_DE_AJUSTES)).toEqual(AJUSTES);
    if (version >= 3) expect(servidor.datosDe('estimulos', ESTIMULO_ID)).toMatchObject({ texto: 'callejón' });
    expect(await almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('una pestaña vieja abierta no impide migrar', async () => {
    const nombre = crypto.randomUUID();
    await crearEnVersion(version, nombre);
    const { almacen } = await abrirNavegador(new ServidorFalso(), nombre);
    expect(await almacen.letras.listar()).toHaveLength(1);
  });

  it('una migración que se corta no deja nada a medias y se puede repetir', async () => {
    const nombre = crypto.randomUUID();
    (await crearEnVersion(version, nombre)).close();
    const pendientes = MIGRACIONES.slice(version);
    const cortada = [
      ...MIGRACIONES.slice(0, version),
      ...pendientes,
      (_: IDBDatabase, transaccion: IDBTransaction) => transaccion.abort(),
    ];
    await expect(abrirBase(nombre, cortada)).rejects.toThrow();
    const { almacen } = await abrirNavegador(new ServidorFalso(), nombre);
    expect(await almacen.letras.listar()).toHaveLength(1);
    expect(await almacen.estimulos.listar()).toHaveLength(version >= 3 ? 1 : 0);
    expect(await almacen.respaldo.listar()).toHaveLength(version >= 2 ? 2 : 1);
  });
});

it('una fila dañada en cada tienda no impide cargar ni sincronizar las demás, y no se pisa', async () => {
  const servidor = new ServidorFalso();
  const { nombre, almacen, sincronizar, danos } = await abrirNavegador(servidor);
  await almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await almacen.letras.guardar(LETRA_ID, LETRA);
  const tiendas = ['libretas', 'letras', 'ajustes', 'pistas', 'sesiones', 'estimulos', 'tomas'] as const;
  for (const tienda of tiendas) {
    for (const [id, datos] of [
      ['rota-1', null],
      ['rota-2', 7],
      ['rota-3', { libretaId: LIBRETA_ID, letraId: LETRA_ID }],
    ] as const) {
      await ponerCruda(nombre, tienda, { ...MARCAS, id, datos });
    }
  }
  for (const tienda of tiendas) {
    expect(await almacen[tienda].listar()).toHaveLength(['libretas', 'letras'].includes(tienda) ? 1 : 0);
  }
  expect(await almacen.respaldo.listar()).toEqual([]);
  expect(danos).toHaveLength(21);
  await sincronizar();
  expect(servidor.datosDe('letras', LETRA_ID)).not.toBeNull();
  await expect(almacen.letras.modificar('rota-1', (datos) => datos)).rejects.toThrow();
  expect(await leerCrudas(nombre, 'letras')).toHaveLength(4);
});
