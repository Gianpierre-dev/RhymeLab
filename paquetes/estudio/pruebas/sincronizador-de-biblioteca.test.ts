import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { abrirAlmacen } from '../src/almacen/almacen-indexeddb';
import { abrirBase, MIGRACIONES } from '../src/almacen/base';
import type { Almacen, Novedad, RecursoConArchivo } from '../src/almacen/tipos';
import { trasladar } from '../src/cuenta/traslado';
import { Sincronizador } from '../src/sincronizacion/sincronizador';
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
} from './archivos-de-prueba';
import { ServidorFalso } from './servidor-falso';

let servidor: ServidorFalso;
let uno: Navegador;
let otro: Navegador;

interface Navegador {
  readonly almacen: Almacen;
  readonly novedades: Novedad[];
  sincronizar(): Promise<void>;
}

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

/** Lo que hace la cola de subidas cuando termina con un archivo. */
async function respaldar({ almacen }: Navegador, recurso: RecursoConArchivo, id: string) {
  const archivoId = servidor.confirmarArchivo();
  await almacen.respaldo.confirmarSubida(recurso, id, { archivoId, duracionSegundos: 61.5 });
  return archivoId;
}

async function descargar({ almacen }: Navegador, recurso: RecursoConArchivo, id: string) {
  const { archivoId } = (await almacen[recurso].leer(id))?.datos ?? {};
  const archivo = recurso === 'pistas' ? PISTA.archivo : TOMA.audio;
  if (archivoId === undefined || archivo === null) throw new Error('No hay nada que descargar');
  return almacen.respaldo.guardarDescarga(recurso, id, { archivoId, archivo });
}

/** Los dos navegadores tienen la letra, la pista y la toma, con sus archivos. */
async function emparejar(): Promise<void> {
  await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await uno.almacen.letras.guardar(LETRA_ID, LETRA);
  await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
  await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
  await respaldar(uno, 'pistas', PISTA_ID);
  await respaldar(uno, 'tomas', TOMA_ID);
  await uno.sincronizar();
  await otro.sincronizar();
  await descargar(otro, 'pistas', PISTA_ID);
  await descargar(otro, 'tomas', TOMA_ID);
  servidor.envios.length = 0;
  otro.novedades.length = 0;
}

beforeEach(async () => {
  servidor = new ServidorFalso();
  uno = await abrir();
  otro = await abrir();
});

describe('orden de envío', () => {
  it('una pista espera a que su archivo esté confirmado', async () => {
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    await uno.sincronizar();
    expect(servidor.envios).toEqual([]);
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });

    await respaldar(uno, 'pistas', PISTA_ID);
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 1, detenidos: 0 });
    await uno.sincronizar();
    expect(servidor.envios.map(({ recurso }) => recurso)).toEqual(['pistas']);
    expect(await uno.almacen.pistas.leer(PISTA_ID)).toMatchObject({ version: 1, pendiente: false });
  });

  it('la letra sale antes que su toma, aunque la toma se haya escrito antes', async () => {
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await respaldar(uno, 'tomas', TOMA_ID);
    await uno.almacen.letras.guardar(LETRA_ID, LETRA);
    await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await uno.sincronizar();
    expect(servidor.envios.map(({ recurso }) => recurso)).toEqual(['libretas', 'letras', 'tomas']);
    expect(servidor.datosDe('tomas', TOMA_ID)).toMatchObject({ letraId: LETRA_ID });
  });

  it('una toma cuya letra no cabe espera, y sale cuando la letra entra', async () => {
    servidor.maximoDeLetras = 0;
    await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await uno.almacen.letras.guardar(LETRA_ID, LETRA);
    await uno.almacen.tomas.guardar(TOMA_ID, TOMA);
    await respaldar(uno, 'tomas', TOMA_ID);
    await uno.sincronizar();
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 2, detenidos: 2 });

    servidor.maximoDeLetras = 5;
    await uno.almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, titulo: 'Otra vez' }));
    await uno.sincronizar();
    expect(servidor.datosDe('tomas', TOMA_ID)).not.toBeNull();
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });
});

describe('llegada a otro navegador', () => {
  it('la pista aparece con su rejilla antes de tener el audio, y no vuelve a la cola', async () => {
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    const archivoId = await respaldar(uno, 'pistas', PISTA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    expect((await otro.almacen.pistas.leer(PISTA_ID))?.datos).toEqual({
      ...PISTA,
      archivo: null,
      archivoId,
    });
    expect(otro.novedades).toMatchObject([
      { recurso: 'pistas', id: PISTA_ID, previos: null, datos: { archivo: null, bpm: 93.5 } },
    ]);
    expect(await otro.almacen.cambios.tomar('pistas')).toEqual([]);

    expect(await descargar(otro, 'pistas', PISTA_ID)).toBe(true);
    const guardada = await otro.almacen.pistas.leer(PISTA_ID);
    expect(guardada).toMatchObject({ version: 1, pendiente: false });
    expect(await bytesDe(guardada?.datos.archivo)).toEqual([1, 2, 3, 250]);
    expect(await otro.almacen.cambios.tomar('pistas')).toEqual([]);
  });

  it('cambiar la rejilla llega al otro sin volver a descargar', async () => {
    await emparejar();
    await uno.almacen.pistas.modificar(PISTA_ID, (datos) => ({ ...datos, bpm: 100 }));
    await uno.sincronizar();
    await otro.sincronizar();
    const datos = (await otro.almacen.pistas.leer(PISTA_ID))?.datos;
    expect(datos?.bpm).toBe(100);
    expect(await bytesDe(datos?.archivo)).toEqual([1, 2, 3, 250]);
  });

  it('una descarga que llega tarde no pisa un archivo más nuevo ni revive lo borrado', async () => {
    await emparejar();
    const viejo = { archivoId: crypto.randomUUID(), archivo: new Blob(['viejo']) };
    expect(await otro.almacen.respaldo.guardarDescarga('pistas', PISTA_ID, viejo)).toBe(false);
    const { archivoId = '' } = (await otro.almacen.pistas.leer(PISTA_ID))?.datos ?? {};
    await otro.almacen.pistas.borrar(PISTA_ID);
    const tarde = { ...viejo, archivoId };
    expect(await otro.almacen.respaldo.guardarDescarga('pistas', PISTA_ID, tarde)).toBe(false);
    expect(await otro.almacen.pistas.listar()).toEqual([]);
  });
});

describe('conflictos', () => {
  it('una pista se fusiona: la rejilla va entera y el nombre aparte, sin copia', async () => {
    await emparejar();
    await uno.almacen.pistas.modificar(PISTA_ID, (datos) => ({ ...datos, nombre: 'nuevo.wav' }));
    await uno.sincronizar();
    await otro.almacen.pistas.modificar(PISTA_ID, (datos) => ({ ...datos, primerTiempo: 1.5 }));
    await otro.sincronizar();
    await uno.sincronizar();
    for (const { almacen } of [uno, otro]) {
      const [unica, ...copias] = await almacen.pistas.listar();
      expect(copias).toEqual([]);
      expect(unica?.datos).toMatchObject({ nombre: 'nuevo.wav', bpm: 93.5, primerTiempo: 1.5 });
      expect(await bytesDe(unica?.datos.archivo)).toEqual([1, 2, 3, 250]);
    }
  });

  it('si los dos movieron la rejilla, vale entera la del último que sincroniza', async () => {
    await emparejar();
    await uno.almacen.pistas.modificar(PISTA_ID, (datos) => ({ ...datos, bpm: 80 }));
    await uno.sincronizar();
    await otro.almacen.pistas.modificar(PISTA_ID, (datos) => ({ ...datos, primerTiempo: 2 }));
    await otro.sincronizar();
    expect(servidor.datosDe('pistas', PISTA_ID)).toMatchObject({ bpm: 93.5, primerTiempo: 2 });
  });

  it('una toma conserva la latencia corregida en cualquiera de los dos', async () => {
    await emparejar();
    await uno.almacen.tomas.modificar(TOMA_ID, (datos) => ({ ...datos, latencia: 0.1 }));
    await uno.sincronizar();
    await otro.almacen.tomas.modificar(TOMA_ID, (datos) => ({ ...datos, desfase: 2 }));
    await otro.sincronizar();
    expect(servidor.datosDe('tomas', TOMA_ID)).toMatchObject({ latencia: 0.1, desfase: 2 });
    expect((await otro.almacen.tomas.leer(TOMA_ID))?.datos).toMatchObject({ latencia: 0.1, desfase: 2 });
  });
});

describe('borrado', () => {
  it('borrar una pista la quita del otro navegador y borra su archivo', async () => {
    await emparejar();
    expect(servidor.archivos.size).toBe(2);
    await uno.almacen.pistas.borrar(PISTA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    expect(await otro.almacen.pistas.listar()).toEqual([]);
    expect(servidor.archivos.size).toBe(1);
    expect(otro.novedades).toMatchObject([{ recurso: 'pistas', id: PISTA_ID, datos: null }]);
  });

  it('borrar una letra borra sus tomas en los dos lados, sin dejar nada pendiente', async () => {
    await emparejar();
    await uno.almacen.letras.borrar(LETRA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    expect(await otro.almacen.tomas.listar()).toEqual([]);
    for (const { almacen } of [uno, otro]) {
      expect(await almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
    }
    expect(servidor.archivos.size).toBe(1);
  });

  it('borrar una que nunca se respaldó no deja rastro', async () => {
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    await uno.almacen.pistas.borrar(PISTA_ID);
    await uno.sincronizar();
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
    expect(servidor.datosDe('pistas', PISTA_ID)).toBeNull();
  });

  it('si se borró allá mientras se editaba aquí, vuelve con un respaldo nuevo', async () => {
    await emparejar();
    await otro.almacen.pistas.modificar(PISTA_ID, (datos) => ({ ...datos, bpm: 77 }));
    await uno.almacen.pistas.borrar(PISTA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    const archivos = await otro.almacen.respaldo.listar();
    expect(archivos.find(({ id }) => id === PISTA_ID)).toMatchObject({ archivoId: null });
    await respaldar(otro, 'pistas', PISTA_ID);
    await otro.sincronizar();
    expect(servidor.datosDe('pistas', PISTA_ID)).toMatchObject({ bpm: 77 });
    expect(await otro.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('pero si aquí no estaba el audio, no hay qué conservar: queda borrada', async () => {
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    await respaldar(uno, 'pistas', PISTA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    await otro.almacen.pistas.modificar(PISTA_ID, (datos) => ({ ...datos, bpm: 77 }));
    await uno.almacen.pistas.borrar(PISTA_ID);
    await uno.sincronizar();
    otro.novedades.length = 0;
    await otro.sincronizar();
    expect(await otro.almacen.pistas.listar()).toEqual([]);
    expect(await otro.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
    expect(otro.novedades).toMatchObject([{ id: PISTA_ID, datos: null }]);
  });
});

describe('archivo que el servidor no reconoce', () => {
  it('vuelve a pedir respaldo, cuenta el rechazo y lo olvida al lograrlo', async () => {
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    const archivoId = await respaldar(uno, 'pistas', PISTA_ID);
    servidor.archivos.delete(archivoId);
    await uno.sincronizar();
    expect(await uno.almacen.respaldo.listar()).toMatchObject([
      { id: PISTA_ID, archivoId: null, rechazos: 1, registrado: false },
    ]);
    expect(await bytesDe((await uno.almacen.pistas.leer(PISTA_ID))?.datos.archivo)).toHaveLength(4);

    await respaldar(uno, 'pistas', PISTA_ID);
    await uno.sincronizar();
    expect(await uno.almacen.respaldo.listar()).toMatchObject([{ registrado: true, rechazos: 0 }]);
  });
});

describe('subidas a medias', () => {
  it('se recuerdan al volver a abrir, sin su dirección, y se olvidan al confirmar', async () => {
    const nombre = crypto.randomUUID();
    const antes = await abrir(nombre);
    await antes.almacen.pistas.guardar(PISTA_ID, PISTA);
    await antes.almacen.respaldo.empezarSubida('pistas', PISTA_ID, 'archivo-a-medias');
    antes.almacen.cerrar();
    const { almacen } = await abrir(nombre);
    expect(await almacen.respaldo.listar()).toMatchObject([
      { recurso: 'pistas', id: PISTA_ID, subidaEmpezada: 'archivo-a-medias', archivoId: null },
    ]);
    await almacen.respaldo.confirmarSubida('pistas', PISTA_ID, {
      archivoId: crypto.randomUUID(),
      duracionSegundos: 3,
    });
    expect(await almacen.respaldo.listar()).toMatchObject([{ subidaEmpezada: null }]);
  });

  it('confirmar la de una pista ya borrada no la revive', async () => {
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    await uno.almacen.respaldo.empezarSubida('pistas', PISTA_ID, 'archivo-a-medias');
    await uno.almacen.pistas.borrar(PISTA_ID);
    await respaldar(uno, 'pistas', PISTA_ID);
    expect(await uno.almacen.pistas.listar()).toEqual([]);
    expect(await uno.almacen.respaldo.listar()).toEqual([]);
  });

  it('pasar todo a otra base también las quita', async () => {
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    await uno.almacen.respaldo.empezarSubida('pistas', PISTA_ID, 'archivo-a-medias');
    await trasladar(uno.almacen, otro.almacen, { conEstreno: false });
    await uno.almacen.pistas.guardar(PISTA_ID, PISTA);
    expect(await uno.almacen.respaldo.listar()).toMatchObject([{ subidaEmpezada: null }]);
  });
});

it('una base anterior conserva sus pistas y tomas, y quedan listas para respaldar', async () => {
  const nombre = crypto.randomUUID();
  const base = await abrirBase(nombre, MIGRACIONES.slice(0, 3));
  const marcas = { version: 0, pendiente: true, eliminado: false, actualizadoEn: TOMA.grabadaEn };
  // Como se guardaban: sin duración.
  const { nombre: nombreDePista, archivo, bpm, compas, primerTiempo } = PISTA;
  const antigua = { nombre: nombreDePista, archivo, bpm, compas, primerTiempo };
  const transaccion = base.transaction(['pistas', 'tomas', 'cambios'], 'readwrite');
  transaccion.objectStore('pistas').put({ ...marcas, id: PISTA_ID, datos: antigua });
  transaccion.objectStore('tomas').put({ ...marcas, id: TOMA_ID, datos: TOMA });
  const cambios = transaccion.objectStore('cambios');
  cambios.add({ idCambio: crypto.randomUUID(), recurso: 'pistas', id: PISTA_ID, envio: null });
  cambios.add({ idCambio: crypto.randomUUID(), recurso: 'tomas', id: TOMA_ID, envio: null });
  await new Promise((cumplir) => (transaccion.oncomplete = cumplir));
  base.close();

  const migrado = await abrir(nombre);
  const archivos = await migrado.almacen.respaldo.listar();
  expect(archivos).toMatchObject([
    { recurso: 'pistas', id: PISTA_ID, archivoId: null, duracionSegundos: null },
    { recurso: 'tomas', id: TOMA_ID, archivoId: null, duracionSegundos: 12.5 },
  ]);
  expect(await bytesDe(archivos[0]?.archivo)).toEqual([1, 2, 3, 250]);
  await respaldar(migrado, 'pistas', PISTA_ID);
  await migrado.sincronizar();
  expect(servidor.datosDe('pistas', PISTA_ID)).toMatchObject({ bpm: 93.5, duracionSegundos: 61.5 });
});
