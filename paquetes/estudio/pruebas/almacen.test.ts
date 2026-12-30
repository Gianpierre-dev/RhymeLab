import 'fake-indexeddb/auto';
import {
  ESQUEMAS_DE_RECURSO,
  ID_DE_AJUSTES,
  LIMITES,
  type DatosDeLetra,
  type DatosDeLibreta,
} from '@rhymelab/contratos';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirAlmacen } from '../src/almacen/almacen-indexeddb';
import { abrirBase, MIGRACIONES } from '../src/almacen/base';
import type { Almacen, DatosDePista, DatosDeSesion, DatosDeToma } from '../src/almacen/tipos';
import { AJUSTES_DE_RITMO_INICIALES } from '../src/logica/transporte';

const LIBRETA_ID = '11111111-1111-4111-8111-111111111111';
const OTRA_LIBRETA_ID = '22222222-2222-4222-8222-222222222222';
const LETRA_ID = '33333333-3333-4333-8333-333333333333';
const OTRA_LETRA_ID = '44444444-4444-4444-8444-444444444444';
const PISTA_ID = '55555555-5555-4555-8555-555555555555';
const SESION_ID = '66666666-6666-4666-8666-666666666666';

const LIBRETA: DatosDeLibreta = {
  nombre: 'Barras del barrio',
  pronunciaciones: [
    {
      palabra: 'Duki',
      silabas: [
        { fonemas: 'du', nucleo: 'u', tonica: true, letras: 2 },
        { fonemas: 'ki', nucleo: 'i', tonica: false, letras: 2 },
      ],
    },
  ],
};
const LETRA: DatosDeLetra = {
  libretaId: LIBRETA_ID,
  titulo: 'Estreno',
  texto: 'mente frágil, siempre ágil',
  rimasManuales: [
    [
      { inicio: 6, fin: 12 },
      { inicio: 22, fin: 26 },
    ],
  ],
  acentosForzados: [{ inicio: 14, fin: 21, tonica: null }],
  copiaDe: null,
};
const SESION: DatosDeSesion = {
  modo: 'terminaciones',
  intervalo: { unidad: 'compases', cada: 4 },
  iniciadaEn: '2026-12-29T10:00:00.000Z',
  finalizadaEn: '2026-12-29T10:01:30.000Z',
  duracionSegundos: 90,
  estimulos: ['-ción', '-ente'],
};
const PISTA: DatosDePista = {
  nombre: 'beat.wav',
  archivo: new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'audio/wav' }),
  bpm: 93.5,
  compas: { pulsos: 6, figura: 8 },
  primerTiempo: 0.37,
};

const TOMA_ID = '77777777-7777-4777-8777-777777777777';
const OTRA_TOMA_ID = '88888888-8888-4888-8888-888888888888';
const TOMA: DatosDeToma = {
  letraId: LETRA_ID,
  audio: new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' }),
  duracionSegundos: 12.5,
  inicioDePista: 0.37,
  latencia: 0.042,
  desfase: -1,
  beat: {
    pista: { nombre: 'beat.wav', duracion: 120 },
    ajustes: { ...AJUSTES_DE_RITMO_INICIALES, bpm: 93.5, velocidad: 0.8, tono: -2 },
  },
  grabadaEn: '2026-12-29T10:00:00.000Z',
};

let nombre = '';
let almacen: Almacen;
const alEncontrarDano = vi.fn();

const abrir = () => abrirAlmacen({ nombre, alEncontrarDano });

/** Lee o escribe en la base sin pasar por el almacén. */
async function enLaBase<T>(tarea: (base: IDBDatabase) => IDBRequest<T>): Promise<T> {
  const base = await abrirBase(nombre);
  const peticion = tarea(base);
  const resultado = await new Promise<T>((cumplir, fallar) => {
    peticion.onsuccess = () => cumplir(peticion.result);
    peticion.onerror = () => fallar(new Error('La petición falló'));
  });
  base.close();
  return resultado;
}

const leerCrudo = (recurso: string, id: string): Promise<unknown> =>
  enLaBase((base) => base.transaction(recurso).objectStore(recurso).get(id) as IDBRequest<unknown>);
const escribirCrudo = (recurso: string, valor: unknown) =>
  enLaBase((base) => base.transaction(recurso, 'readwrite').objectStore(recurso).put(valor));

beforeEach(async () => {
  nombre = crypto.randomUUID();
  alEncontrarDano.mockClear();
  almacen = await abrir();
});

describe('ida y vuelta', () => {
  it.each([
    ['libretas', LIBRETA_ID, LIBRETA],
    ['letras', LETRA_ID, LETRA],
    ['ajustes', ID_DE_AJUSTES, { perfil: 'caribeno', tolerancia: 'flexible', alcanceVersos: 'todo' }],
    ['sesiones', SESION_ID, SESION],
  ] as const)('%s se recupera igual al volver a abrir', async (recurso, id, datos) => {
    const coleccion = almacen[recurso] as { guardar(id: string, datos: unknown): Promise<void> };
    await coleccion.guardar(id, datos);
    almacen.cerrar();
    almacen = await abrir();
    expect(await almacen[recurso].leer(id)).toMatchObject({ id, datos });
    expect(await almacen[recurso].listar()).toHaveLength(1);
  });

  it('una pista conserva los bytes y el tipo del archivo, y su rejilla', async () => {
    await almacen.pistas.guardar(PISTA_ID, PISTA);
    const datos = (await almacen.pistas.leer(PISTA_ID))?.datos;
    expect(datos).toMatchObject({
      nombre: 'beat.wav',
      bpm: 93.5,
      compas: { pulsos: 6, figura: 8 },
      primerTiempo: 0.37,
    });
    expect(datos?.archivo?.type).toBe('audio/wav');
    expect([...new Uint8Array((await datos?.archivo?.arrayBuffer()) ?? [])]).toEqual([1, 2, 3, 250]);
  });

  it('una toma conserva su audio y en qué condiciones se grabó', async () => {
    await almacen.tomas.guardar(TOMA_ID, TOMA);
    almacen.cerrar();
    almacen = await abrir();
    const registro = await almacen.tomas.leer(TOMA_ID);
    expect(registro).toMatchObject({ version: 0, pendiente: true });
    const { audio, ...datos } = registro?.datos ?? TOMA;
    const { audio: original, ...esperados } = TOMA;
    expect(datos).toEqual(esperados);
    expect(audio?.type).toBe('audio/wav');
    expect(await audio?.arrayBuffer()).toEqual(await original?.arrayBuffer());
    // Su registro espera a que el audio esté en la nube.
    expect(await almacen.cambios.tomar('tomas')).toEqual([]);
  });

  it('lo que no existe se lee como undefined', async () => {
    expect(await almacen.letras.leer(LETRA_ID)).toBeUndefined();
    expect(await almacen.letras.listar()).toEqual([]);
  });

  it('recuerda por separado cada dato del dispositivo', async () => {
    expect(await almacen.leerDispositivo()).toEqual({});
    await almacen.recordar({ letraAbierta: LETRA_ID });
    await almacen.recordar({ pistaAbierta: PISTA_ID });
    await almacen.recordar({ letraAbierta: OTRA_LETRA_ID });
    expect(await almacen.leerDispositivo()).toEqual({
      letraAbierta: OTRA_LETRA_ID,
      pistaAbierta: PISTA_ID,
    });
    await almacen.recordar({ pistaAbierta: undefined });
    expect(await almacen.leerDispositivo()).toEqual({ letraAbierta: OTRA_LETRA_ID });
  });

  it('está por estrenar solo hasta la primera libreta, aunque después se borre', async () => {
    expect(await almacen.estaPorEstrenar()).toBe(true);
    await almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await almacen.libretas.borrar(LIBRETA_ID);
    expect(await almacen.estaPorEstrenar()).toBe(false);
  });
});

describe('marcas del registro', () => {
  it('un registro nuevo tiene versión 0, está pendiente y lleva su fecha', async () => {
    const antes = new Date().toISOString();
    await almacen.letras.guardar(LETRA_ID, LETRA);
    const registro = await almacen.letras.leer(LETRA_ID);
    expect(registro).toMatchObject({ version: 0, pendiente: true });
    expect((registro?.actualizadoEn ?? '') >= antes).toBe(true);
  });

  it('confirmar fija la versión y quita la marca; escribir la vuelve a poner sin tocar la versión', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    const [cambio] = await almacen.cambios.tomar('letras');
    await almacen.cambios.confirmar(cambio?.idCambio ?? '', 7);
    expect(await almacen.letras.leer(LETRA_ID)).toMatchObject({ version: 7, pendiente: false });
    await almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, titulo: 'Otro' }));
    expect(await almacen.letras.leer(LETRA_ID)).toMatchObject({ version: 7, pendiente: true });
  });
});

describe('cola de cambios', () => {
  it('cumple el contrato de envío de la API', async () => {
    await almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.letras.guardar(OTRA_LETRA_ID, LETRA);
    await almacen.letras.borrar(OTRA_LETRA_ID);
    for (const recurso of ['libretas', 'letras'] as const) {
      const cambios = await almacen.cambios.tomar(recurso);
      const envio = ESQUEMAS_DE_RECURSO[recurso].envio['~standard'].validate({ cambios });
      expect(envio).not.toHaveProperty('issues');
    }
  });

  it('junta las escrituras seguidas de un registro y entrega la última', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, titulo: 'Final' }));
    const cambios = await almacen.cambios.tomar('letras');
    expect(cambios).toEqual([
      {
        idCambio: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        id: LETRA_ID,
        versionConocida: 0,
        eliminado: false,
        datos: { ...LETRA, titulo: 'Final' },
      },
    ]);
    // No quedó otro cambio esperando detrás.
    await almacen.cambios.confirmar(cambios[0]?.idCambio ?? '', 1);
    expect(await almacen.cambios.tomar('letras')).toEqual([]);
    expect(await almacen.letras.leer(LETRA_ID)).toMatchObject({ version: 1, pendiente: false });
  });

  it('un cambio tomado se reenvía idéntico aunque el registro siga cambiando', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    const primero = await almacen.cambios.tomar('letras');
    await almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, titulo: 'Después' }));
    expect(await almacen.cambios.tomar('letras')).toEqual(primero);
  });

  it('al confirmar, lo escrito después sale en otro cambio con la versión nueva', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    const [primero] = await almacen.cambios.tomar('letras');
    await almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, titulo: 'Después' }));
    await almacen.cambios.confirmar(primero?.idCambio ?? '', 3);

    expect(await almacen.letras.leer(LETRA_ID)).toMatchObject({ version: 3, pendiente: true });
    const [segundo] = await almacen.cambios.tomar('letras');
    expect(segundo).toMatchObject({ versionConocida: 3, datos: { titulo: 'Después' } });
    expect(segundo?.idCambio).not.toBe(primero?.idCambio);

    await almacen.cambios.confirmar(segundo?.idCambio ?? '', 4);
    expect(await almacen.cambios.tomar('letras')).toEqual([]);
  });

  it('confirmar un cambio desconocido no altera nada', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.cambios.confirmar(crypto.randomUUID(), 9);
    expect(await almacen.letras.leer(LETRA_ID)).toMatchObject({ version: 0, pendiente: true });
    expect(await almacen.cambios.tomar('letras')).toHaveLength(1);
  });

  it('separa los recursos, respeta el orden de escritura y el límite', async () => {
    await almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await almacen.letras.guardar(OTRA_LETRA_ID, LETRA);
    await almacen.letras.guardar(LETRA_ID, LETRA);
    const ids = (await almacen.cambios.tomar('letras')).map(({ id }) => id);
    expect(ids).toEqual([OTRA_LETRA_ID, LETRA_ID]);
    expect(await almacen.cambios.tomar('letras', 1)).toHaveLength(1);
    expect(await almacen.cambios.tomar('pistas')).toEqual([]);
  });

  it('lo del dispositivo no entra en la cola', async () => {
    await almacen.recordar({ letraAbierta: LETRA_ID });
    expect(await enLaBase((base) => base.transaction('cambios').objectStore('cambios').count())).toBe(0);
  });
});

describe('borrado lógico', () => {
  it('oculta el registro, deja su marca sin datos y anota el cambio', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.letras.borrar(LETRA_ID);

    expect(await almacen.letras.leer(LETRA_ID)).toBeUndefined();
    expect(await almacen.letras.listar()).toEqual([]);
    expect(alEncontrarDano).not.toHaveBeenCalled();
    const crudo = await leerCrudo('letras', LETRA_ID);
    expect(crudo).toMatchObject({ id: LETRA_ID, eliminado: true, pendiente: true });
    expect(crudo).not.toHaveProperty('datos');
    const [cambio] = await almacen.cambios.tomar('letras');
    expect(cambio).toMatchObject({ id: LETRA_ID, eliminado: true });
    expect(cambio).not.toHaveProperty('datos');
  });

  it('un guardado atrasado no revive lo borrado', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.letras.borrar(LETRA_ID);
    await expect(almacen.letras.modificar(LETRA_ID, (datos) => datos)).rejects.toThrow('Ya no existe');
    expect(await almacen.letras.leer(LETRA_ID)).toBeUndefined();
  });

  it('modificar lo que nunca se guardó falla: no hay dónde escribirlo', async () => {
    await expect(almacen.letras.modificar(LETRA_ID, () => LETRA)).rejects.toThrow('Ya no existe');
    expect(await almacen.cambios.tomar('letras')).toEqual([]);
  });

  it('borrar una libreta borra sus letras y ninguna otra', async () => {
    await almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await almacen.libretas.guardar(OTRA_LIBRETA_ID, LIBRETA);
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.letras.guardar(OTRA_LETRA_ID, { ...LETRA, libretaId: OTRA_LIBRETA_ID });
    await almacen.libretas.borrar(LIBRETA_ID);

    expect((await almacen.libretas.listar()).map(({ id }) => id)).toEqual([OTRA_LIBRETA_ID]);
    expect((await almacen.letras.listar()).map(({ id }) => id)).toEqual([OTRA_LETRA_ID]);
    const cambios = await almacen.cambios.tomar('letras');
    expect(cambios.map(({ id, eliminado }) => [id, eliminado])).toEqual([
      [LETRA_ID, true],
      [OTRA_LETRA_ID, false],
    ]);
  });

  it('borrar una letra borra sus tomas, con su audio, y ninguna otra', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.tomas.guardar(TOMA_ID, TOMA);
    await almacen.tomas.guardar(OTRA_TOMA_ID, { ...TOMA, letraId: OTRA_LETRA_ID });
    await almacen.letras.borrar(LETRA_ID);
    expect((await almacen.tomas.listar()).map(({ id }) => id)).toEqual([OTRA_TOMA_ID]);
    expect(await leerCrudo('tomas', TOMA_ID)).not.toHaveProperty('datos');
  });

  it('borrar una libreta borra también las tomas de sus letras', async () => {
    await almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.tomas.guardar(TOMA_ID, TOMA);
    await almacen.libretas.borrar(LIBRETA_ID);
    expect(await almacen.tomas.listar()).toEqual([]);
  });

  it('borrar lo que no existe no anota nada', async () => {
    await almacen.letras.borrar(LETRA_ID);
    expect(await almacen.cambios.tomar('letras')).toEqual([]);
  });
});

describe('texto y rangos', () => {
  it('se escriben juntos: si los rangos no caben en el texto nuevo, no cambia nada', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    const [antes] = await almacen.cambios.tomar('letras');
    await almacen.cambios.confirmar(antes?.idCambio ?? '', 1);

    await expect(
      almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, texto: 'corto' })),
    ).rejects.toThrow('Un rango se sale del texto de la letra.');
    expect(await almacen.letras.leer(LETRA_ID)).toMatchObject({ pendiente: false, datos: LETRA });
    expect(await almacen.cambios.tomar('letras')).toEqual([]);
  });

  it('dos modificaciones simultáneas de campos distintos conservan ambas', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await Promise.all([
      almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, titulo: 'Nuevo' })),
      almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, texto: `${datos.texto}!` })),
    ]);
    expect((await almacen.letras.leer(LETRA_ID))?.datos).toMatchObject({
      titulo: 'Nuevo',
      texto: `${LETRA.texto}!`,
      rimasManuales: LETRA.rimasManuales,
    });
  });

  it('si falla anotar el cambio, tampoco queda el registro', async () => {
    const agregar = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
      throw new Error('Sin espacio');
    });
    await expect(almacen.letras.guardar(LETRA_ID, LETRA)).rejects.toThrow('Sin espacio');
    agregar.mockRestore();
    expect(await leerCrudo('letras', LETRA_ID)).toBeUndefined();
  });

  it('no guarda lo que después no podría leer', async () => {
    const texto = 'a'.repeat(LIMITES.textoDeLetra + 1);
    await expect(almacen.letras.guardar(LETRA_ID, { ...LETRA, texto })).rejects.toThrow(
      'No puede superar los 100000 caracteres.',
    );
    expect(await almacen.letras.leer(LETRA_ID)).toBeUndefined();
  });
});

describe('registro dañado', () => {
  const marcas = { version: 0, pendiente: false, eliminado: false, actualizadoEn: SESION.iniciadaEn };

  it.each([
    ['letras', { ...LETRA, texto: 42 }],
    ['letras', { ...LETRA, acentosForzados: [{ inicio: 90, fin: 99, tonica: 0 }] }],
    ['libretas', { nombre: 'Sin diccionario' }],
    ['ajustes', { perfil: 'marciano', tolerancia: 'estricta', alcanceVersos: 4 }],
    ['pistas', { ...PISTA, archivo: 'no es un archivo' }],
    // Sin archivo aquí ni en la nube.
    ['pistas', { ...PISTA, archivo: null }],
    ['tomas', { ...TOMA, audio: null }],
    ['pistas', { ...PISTA, bpm: 0 }],
    ['pistas', { ...PISTA, compas: { pulsos: 4, figura: 5 } }],
    ['pistas', { ...PISTA, primerTiempo: Number.NaN }],
    ['sesiones', { ...SESION, modo: 'otro' }],
    ['sesiones', { ...SESION, intervalo: { unidad: 'compases', cada: 0 } }],
    ['sesiones', { ...SESION, estimulos: [1] }],
    ['tomas', { ...TOMA, audio: 'no es un archivo' }],
    ['tomas', { ...TOMA, latencia: Number.NaN }],
    ['tomas', { ...TOMA, desfase: 0.5 }],
    ['tomas', { ...TOMA, duracionSegundos: 0 }],
    ['tomas', { ...TOMA, grabadaEn: 'ayer' }],
    ['tomas', { ...TOMA, beat: { ...TOMA.beat, pista: { nombre: 1, duracion: 2 } } }],
    ['tomas', { ...TOMA, beat: { ...TOMA.beat, ajustes: { ...TOMA.beat.ajustes, bpm: 0 } } }],
    ['tomas', { ...TOMA, beat: { ...TOMA.beat, ajustes: { ...TOMA.beat.ajustes, velocidad: 9 } } }],
    ['letras', undefined],
  ] as const)('en %s se omite, se avisa y no afecta a los demás', async (recurso, datos) => {
    await escribirCrudo(recurso, { ...marcas, id: 'roto', datos });
    await almacen.sesiones.guardar(SESION_ID, SESION);
    expect(await almacen[recurso].leer('roto')).toBeUndefined();
    expect(await almacen[recurso].listar()).toHaveLength(recurso === 'sesiones' ? 1 : 0);
    expect(alEncontrarDano).toHaveBeenCalledWith(recurso, 'roto', expect.any(String));
  });

  it('modificarlo falla en lugar de pisarlo', async () => {
    const roto = { ...marcas, id: LETRA_ID, datos: { ...LETRA, texto: 42 } };
    await escribirCrudo('letras', roto);
    await expect(almacen.letras.modificar(LETRA_ID, () => LETRA)).rejects.toThrow('dañado');
    expect(await leerCrudo('letras', LETRA_ID)).toEqual(roto);
  });

  it('no sale en los cambios ni impide que salgan los demás', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.letras.guardar(OTRA_LETRA_ID, LETRA);
    await escribirCrudo('letras', { ...marcas, id: LETRA_ID, datos: null });
    expect((await almacen.cambios.tomar('letras')).map(({ id }) => id)).toEqual([OTRA_LETRA_ID]);
  });

  it('un registro sano no avisa', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    await almacen.letras.leer(LETRA_ID);
    expect(alEncontrarDano).not.toHaveBeenCalled();
  });
});

describe('migración de esquema', () => {
  it('al subir de versión aplica solo lo que falta y conserva los datos', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    almacen.cerrar();

    const primeras = MIGRACIONES.map((migrar) => vi.fn(migrar));
    const nueva = vi.fn((base: IDBDatabase, transaccion: IDBTransaction) => {
      base.createObjectStore('futura', { keyPath: 'id' });
      transaccion.objectStore('letras').createIndex('porTitulo', 'datos.titulo');
    });
    const base = await abrirBase(nombre, [...primeras, nueva]);
    expect(primeras.every((migrar) => migrar.mock.calls.length === 0)).toBe(true);
    expect(nueva).toHaveBeenCalledTimes(1);
    expect(base.version).toBe(MIGRACIONES.length + 1);
    expect([...base.objectStoreNames]).toContain('futura');

    const peticion = base
      .transaction('letras')
      .objectStore('letras')
      .index('porTitulo')
      .get('Estreno') as IDBRequest<unknown>;
    await new Promise((cumplir) => (peticion.onsuccess = cumplir));
    expect(peticion.result).toMatchObject({ id: LETRA_ID, datos: LETRA });
    base.close();
  });

  it('una base de antes de las tomas las admite sin perder lo que tenía', async () => {
    const vieja = crypto.randomUUID();
    const anterior = await abrirBase(vieja, MIGRACIONES.slice(0, 1));
    const marcas = { version: 3, pendiente: true, eliminado: false, actualizadoEn: SESION.iniciadaEn };
    const filas = [
      ['libretas', { ...marcas, id: LIBRETA_ID, datos: LIBRETA }],
      ['letras', { ...marcas, id: LETRA_ID, datos: LETRA }],
      ['pistas', { ...marcas, id: PISTA_ID, datos: PISTA }],
      ['sesiones', { ...marcas, id: SESION_ID, datos: SESION }],
      ['cambios', { idCambio: 'uno', recurso: 'letras', id: LETRA_ID, envio: null }],
    ] as const;
    const transaccion = anterior.transaction([...filas.map(([tienda]) => tienda), 'dispositivo'], 'readwrite');
    for (const [tienda, fila] of filas) transaccion.objectStore(tienda).put(fila);
    transaccion.objectStore('dispositivo').put({ letraAbierta: LETRA_ID }, 'estado');
    await new Promise((cumplir) => (transaccion.oncomplete = cumplir));
    anterior.close();

    const actual = await abrirBase(vieja);
    expect([...actual.objectStoreNames]).toContain('tomas');
    actual.close();

    const migrado = await abrirAlmacen({ nombre: vieja, alEncontrarDano });
    expect(await migrado.libretas.leer(LIBRETA_ID)).toMatchObject({ version: 3, datos: LIBRETA });
    expect(await migrado.letras.leer(LETRA_ID)).toMatchObject({ version: 3, datos: LETRA });
    expect(await migrado.sesiones.leer(SESION_ID)).toMatchObject({ version: 3, datos: SESION });
    const pista = (await migrado.pistas.leer(PISTA_ID))?.datos;
    expect(pista).toMatchObject({ nombre: PISTA.nombre, bpm: PISTA.bpm });
    expect([...new Uint8Array((await pista?.archivo?.arrayBuffer()) ?? [])]).toEqual([1, 2, 3, 250]);
    expect((await migrado.cambios.tomar('letras')).map(({ idCambio }) => idCambio)).toEqual(['uno']);
    expect(await migrado.leerDispositivo()).toEqual({ letraAbierta: LETRA_ID });
    await migrado.tomas.guardar(TOMA_ID, TOMA);
    expect(await migrado.tomas.listar()).toHaveLength(1);
    migrado.cerrar();
  });

  it('una base nueva pasa por todas las migraciones en orden', async () => {
    const orden: number[] = [];
    const base = await abrirBase(crypto.randomUUID(), [
      () => orden.push(1),
      () => orden.push(2),
      () => orden.push(3),
    ]);
    expect(orden).toEqual([1, 2, 3]);
    base.close();
  });

  it('una migración que falla deja la versión anterior intacta', async () => {
    await almacen.letras.guardar(LETRA_ID, LETRA);
    almacen.cerrar();
    const falla = () => {
      throw new Error('Migración rota');
    };
    await expect(abrirBase(nombre, [...MIGRACIONES, falla])).rejects.toThrow();
    almacen = await abrir();
    expect((await almacen.letras.leer(LETRA_ID))?.datos).toEqual(LETRA);
  });

  it('una pestaña con la versión anterior cede el paso a la nueva', async () => {
    await expect(abrirBase(nombre, [...MIGRACIONES, () => undefined])).resolves.toBeDefined();
  });
});
