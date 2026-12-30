import 'fake-indexeddb/auto';
import type { DatosDeEstimulo } from '@rhymelab/contratos';
import { beforeEach, describe, expect, it } from 'vitest';
import { abrirAlmacen } from '../src/almacen/almacen-indexeddb';
import { abrirBase, MIGRACIONES } from '../src/almacen/base';
import type { Almacen, DatosDeSesion, Novedad } from '../src/almacen/tipos';
import { trasladar } from '../src/cuenta/traslado';
import { Sincronizador } from '../src/sincronizacion/sincronizador';
import { ServidorFalso } from './servidor-falso';

const SESION_ID = '66666666-6666-4666-8666-666666666666';
const OTRA_SESION_ID = '77777777-7777-4777-8777-777777777777';
const ESTIMULO_ID = '88888888-8888-4888-8888-888888888888';
const ESTIMULO: DatosDeEstimulo = { modo: 'palabras', texto: 'callejón' };
const SESION: DatosDeSesion = {
  modo: 'palabras',
  intervalo: { unidad: 'segundos', cada: 10 },
  iniciadaEn: '2026-12-29T10:00:00.000Z',
  finalizadaEn: '2026-12-29T10:01:30.000Z',
  duracionSegundos: 90,
  estimulos: ['fuego', 'calle'],
};

interface Navegador {
  readonly almacen: Almacen;
  readonly novedades: Novedad[];
  sincronizar(): Promise<void>;
}

let servidor: ServidorFalso;
let uno: Navegador;
let otro: Navegador;

async function abrir(nombre: string = crypto.randomUUID()): Promise<Navegador> {
  const almacen = await abrirAlmacen({ nombre });
  const novedades: Novedad[] = [];
  const sincronizador = new Sincronizador({
    almacen,
    transporte: servidor,
    escribir: async (tarea) => void novedades.push(...(await tarea())),
  });
  return { almacen, novedades, sincronizar: () => sincronizador.ejecutar() };
}

beforeEach(async () => {
  servidor = new ServidorFalso();
  uno = await abrir();
  otro = await abrir();
});

describe('estímulos propios', () => {
  it('llegan al otro navegador, con sus cambios y su borrado', async () => {
    await uno.almacen.estimulos.guardar(ESTIMULO_ID, ESTIMULO);
    await uno.sincronizar();
    await otro.sincronizar();
    expect(await otro.almacen.estimulos.leer(ESTIMULO_ID)).toMatchObject({
      version: 1,
      pendiente: false,
      datos: ESTIMULO,
    });
    expect(otro.novedades).toMatchObject([{ recurso: 'estimulos', id: ESTIMULO_ID, previos: null }]);

    await otro.almacen.estimulos.guardar(ESTIMULO_ID, { ...ESTIMULO, texto: 'esquina' });
    await otro.sincronizar();
    await uno.sincronizar();
    expect((await uno.almacen.estimulos.leer(ESTIMULO_ID))?.datos.texto).toBe('esquina');

    await uno.almacen.estimulos.borrar(ESTIMULO_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    expect(await otro.almacen.estimulos.listar()).toEqual([]);
    expect(await otro.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('en conflicto se fusionan por campo, sin copia', async () => {
    await uno.almacen.estimulos.guardar(ESTIMULO_ID, ESTIMULO);
    await uno.sincronizar();
    await otro.sincronizar();
    await uno.almacen.estimulos.guardar(ESTIMULO_ID, { ...ESTIMULO, modo: 'conceptos' });
    await uno.sincronizar();
    await otro.almacen.estimulos.guardar(ESTIMULO_ID, { ...ESTIMULO, texto: 'esquina' });
    await otro.sincronizar();
    const esperado = { modo: 'conceptos', texto: 'esquina' };
    expect(servidor.datosDe('estimulos', ESTIMULO_ID)).toEqual(esperado);
    expect((await otro.almacen.estimulos.listar()).map(({ datos }) => datos)).toEqual([esperado]);
  });

  it('uno vacío o demasiado largo no se guarda', async () => {
    for (const texto of ['   ', 'a'.repeat(121)]) {
      await expect(uno.almacen.estimulos.guardar(ESTIMULO_ID, { ...ESTIMULO, texto })).rejects.toThrow();
    }
  });

  it('una base anterior los recibe sin perder nada', async () => {
    const nombre = crypto.randomUUID();
    (await abrirBase(nombre, MIGRACIONES.slice(0, 2))).close();
    const viejo = await abrir(nombre);
    await viejo.almacen.estimulos.guardar(ESTIMULO_ID, ESTIMULO);
    await viejo.sincronizar();
    expect(servidor.datosDe('estimulos', ESTIMULO_ID)).toEqual(ESTIMULO);
  });

  it('van con lo demás a la cuenta', async () => {
    await uno.almacen.estimulos.guardar(ESTIMULO_ID, ESTIMULO);
    await trasladar(uno.almacen, otro.almacen, { conEstreno: false });
    expect((await otro.almacen.estimulos.leer(ESTIMULO_ID))?.datos).toEqual(ESTIMULO);
    expect(await uno.almacen.estimulos.listar()).toEqual([]);
  });
});

describe('sesiones', () => {
  it('suben, llegan al otro navegador y no vuelven a la cola', async () => {
    await uno.almacen.sesiones.guardar(SESION_ID, SESION);
    await uno.sincronizar();
    await otro.sincronizar();
    expect(servidor.datosDe('sesiones', SESION_ID)).toEqual(SESION);
    expect((await otro.almacen.sesiones.listar()).map(({ datos }) => datos)).toEqual([SESION]);
    expect(await otro.almacen.cambios.tomar('sesiones')).toEqual([]);
  });

  it('en conflicto queda una sola, la que duró más: una sesión solo crece', async () => {
    await uno.almacen.sesiones.guardar(SESION_ID, SESION);
    await uno.sincronizar();
    const larga: DatosDeSesion = {
      ...SESION,
      finalizadaEn: '2026-12-29T10:05:00.000Z',
      duracionSegundos: 300,
      estimulos: ['fuego', 'calle', 'luna'],
    };
    servidor.escribir('sesiones', SESION_ID, larga);
    await uno.almacen.sesiones.guardar(SESION_ID, { ...SESION, estimulos: ['fuego'] });
    await uno.sincronizar();
    expect((await uno.almacen.sesiones.listar()).map(({ datos }) => datos)).toEqual([larga]);
    expect(servidor.datosDe('sesiones', SESION_ID)).toEqual(larga);
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('si la más larga es la de aquí, esa sube', async () => {
    await uno.almacen.sesiones.guardar(SESION_ID, SESION);
    servidor.escribir('sesiones', SESION_ID, { ...SESION, duracionSegundos: 60, estimulos: ['fuego'] });
    await uno.sincronizar();
    expect(servidor.datosDe('sesiones', SESION_ID)).toEqual(SESION);
    expect(uno.novedades).toEqual([]);
  });

  it('una guardada con el reloj atrasado sale corregida', async () => {
    const nombre = crypto.randomUUID();
    const base = await abrirBase(nombre);
    const marcas = { version: 0, pendiente: true, eliminado: false, actualizadoEn: SESION.iniciadaEn };
    const datos = { ...SESION, finalizadaEn: '2026-12-29T09:00:00.000Z', duracionSegundos: 0 };
    const transaccion = base.transaction(['sesiones', 'cambios'], 'readwrite');
    transaccion.objectStore('sesiones').put({ ...marcas, id: SESION_ID, datos });
    transaccion
      .objectStore('cambios')
      .add({ idCambio: crypto.randomUUID(), recurso: 'sesiones', id: SESION_ID, envio: null });
    await new Promise((cumplir) => (transaccion.oncomplete = cumplir));
    base.close();

    await (await abrir(nombre)).sincronizar();
    expect(servidor.datosDe('sesiones', SESION_ID)).toMatchObject({
      finalizadaEn: SESION.iniciadaEn,
      duracionSegundos: 0,
    });
  });

  it('un lote rechazado con 400 no frena a las demás ni a los otros recursos', async () => {
    servidor.escribir('estimulos', OTRA_SESION_ID, { ...ESTIMULO, texto: 'de fuera' });
    servidor.idNoAdmitido = SESION_ID;
    await uno.almacen.sesiones.guardar(SESION_ID, SESION);
    await uno.almacen.sesiones.guardar(OTRA_SESION_ID, SESION);
    await uno.almacen.estimulos.guardar(ESTIMULO_ID, ESTIMULO);
    await uno.sincronizar();
    expect(servidor.datosDe('sesiones', OTRA_SESION_ID)).toEqual(SESION);
    expect(servidor.datosDe('estimulos', ESTIMULO_ID)).toEqual(ESTIMULO);
    expect(await uno.almacen.estimulos.listar()).toHaveLength(2);
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 1, detenidos: 1 });

    const enviados = servidor.envios.length;
    await uno.sincronizar();
    expect(servidor.envios).toHaveLength(enviados);
  });
});
