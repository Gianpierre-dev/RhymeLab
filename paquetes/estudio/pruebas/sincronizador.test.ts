import 'fake-indexeddb/auto';
import {
  ID_DE_AJUSTES,
  type DatosDeAjuste,
  type DatosDeLetra,
  type DatosDeLibreta,
} from '@rhymelab/contratos';
import { beforeEach, describe, expect, it } from 'vitest';
import { abrirAlmacen } from '../src/almacen/almacen-indexeddb';
import { abrirBase, MIGRACIONES } from '../src/almacen/base';
import type { Almacen, Novedad } from '../src/almacen/tipos';
import { Sincronizador } from '../src/sincronizacion/sincronizador';
import { ServidorFalso } from './servidor-falso';

const LIBRETA_ID = '11111111-1111-4111-8111-111111111111';
const LETRA_ID = '33333333-3333-4333-8333-333333333333';
const OTRA_LETRA_ID = '44444444-4444-4444-8444-444444444444';

const palabra = (texto: string, fonemas = 'a'): DatosDeLibreta['pronunciaciones'][number] => ({
  palabra: texto,
  silabas: [{ fonemas, nucleo: 'a', tonica: true, letras: texto.length }],
});
const LIBRETA: DatosDeLibreta = { nombre: 'Barrio', pronunciaciones: [palabra('ya')] };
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
const AJUSTES: DatosDeAjuste = { perfil: 'latino', tolerancia: 'estricta', alcanceVersos: 4 };

let servidor: ServidorFalso;

/** Un navegador con su copia local, sincronizado con el servidor de la prueba. */
class Navegador {
  readonly novedades: Novedad[] = [];
  readonly #sincronizador: Sincronizador;

  constructor(readonly almacen: Almacen) {
    this.#sincronizador = new Sincronizador({
      almacen,
      transporte: servidor,
      escribir: async (tarea) => void this.novedades.push(...(await tarea())),
    });
  }

  static async abrir(): Promise<Navegador> {
    return new Navegador(await abrirAlmacen({ nombre: crypto.randomUUID() }));
  }

  sincronizar(): Promise<void> {
    return this.#sincronizador.ejecutar();
  }

  async textos(): Promise<string[]> {
    return (await this.almacen.letras.listar()).map(({ datos }) => datos.texto).toSorted();
  }

  escribirTexto(texto: string, id = LETRA_ID): Promise<void> {
    return this.almacen.letras.modificar(id, (datos) => ({
      ...datos,
      texto,
      rimasManuales: [],
      acentosForzados: [],
    }));
  }

  resumen() {
    return this.almacen.sincronia.resumir();
  }
}

let uno: Navegador;
let otro: Navegador;

beforeEach(async () => {
  servidor = new ServidorFalso();
  uno = await Navegador.abrir();
  otro = await Navegador.abrir();
});

/** Los dos navegadores tienen la misma libreta con su letra. */
async function emparejar(): Promise<void> {
  await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await uno.almacen.letras.guardar(LETRA_ID, LETRA);
  await uno.almacen.ajustes.guardar(ID_DE_AJUSTES, AJUSTES);
  await uno.sincronizar();
  await otro.sincronizar();
}

describe('subida y bajada', () => {
  it('sube lo creado sin cuenta, con las libretas antes que las letras', async () => {
    // A propósito, la letra se escribe antes que su libreta.
    await uno.almacen.letras.guardar(LETRA_ID, LETRA);
    await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await uno.almacen.ajustes.guardar(ID_DE_AJUSTES, AJUSTES);
    await uno.sincronizar();

    expect(servidor.envios.map(({ recurso }) => recurso)).toEqual(['libretas', 'letras', 'ajustes']);
    expect(servidor.datosDe('letras', LETRA_ID)).toEqual(LETRA);
    expect(servidor.datosDe('libretas', LIBRETA_ID)).toEqual(LIBRETA);
    expect(servidor.datosDe('ajustes', ID_DE_AJUSTES)).toEqual(AJUSTES);
    expect(await uno.almacen.letras.leer(LETRA_ID)).toMatchObject({ version: 1, pendiente: false });
    expect(await uno.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('otro navegador recibe todo con sus correcciones, y nada vuelve a la cola', async () => {
    await emparejar();
    expect(await otro.almacen.letras.leer(LETRA_ID)).toMatchObject({
      version: 1,
      pendiente: false,
      datos: LETRA,
    });
    expect((await otro.almacen.libretas.leer(LIBRETA_ID))?.datos).toEqual(LIBRETA);
    expect((await otro.almacen.ajustes.leer(ID_DE_AJUSTES))?.datos).toEqual(AJUSTES);

    const enviados = servidor.envios.length;
    expect(await otro.almacen.cambios.tomar('letras')).toEqual([]);
    await otro.sincronizar();
    expect(servidor.envios).toHaveLength(enviados);
  });

  it('un cambio en cada navegador llega al otro', async () => {
    await emparejar();
    await uno.escribirTexto('desde uno');
    await uno.sincronizar();
    await otro.sincronizar();
    expect(await otro.textos()).toEqual(['desde uno']);
    await otro.escribirTexto('desde otro');
    await otro.sincronizar();
    await uno.sincronizar();
    expect(await uno.textos()).toEqual(['desde otro']);
  });

  it('informa lo que llega de fuera, pero no lo que subió este navegador', async () => {
    await emparejar();
    expect(uno.novedades).toEqual([]);
    expect(otro.novedades.map(({ recurso, id }) => [recurso, id])).toEqual([
      ['libretas', LIBRETA_ID],
      ['letras', LETRA_ID],
      ['ajustes', ID_DE_AJUSTES],
    ]);
  });

  it('un borrado llega al otro navegador, con las tomas de la letra', async () => {
    await emparejar();
    await uno.almacen.letras.borrar(LETRA_ID);
    await uno.sincronizar();
    otro.novedades.length = 0;
    await otro.sincronizar();
    expect(await otro.almacen.letras.leer(LETRA_ID)).toBeUndefined();
    expect(otro.novedades).toMatchObject([{ id: LETRA_ID, datos: null, previos: LETRA }]);
    expect(await otro.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('borrar una libreta quita también sus letras en el otro navegador', async () => {
    await emparejar();
    await uno.almacen.libretas.borrar(LIBRETA_ID);
    await uno.sincronizar();
    await otro.sincronizar();
    expect(await otro.almacen.libretas.listar()).toEqual([]);
    expect(await otro.textos()).toEqual([]);
  });

  it('lee todas las páginas y sigue desde el último cursor', async () => {
    servidor.registrosPorPagina = 2;
    servidor.escribir('libretas', LIBRETA_ID, LIBRETA);
    for (let i = 0; i < 5; i += 1) {
      servidor.escribir('letras', crypto.randomUUID(), { ...LETRA, titulo: `Letra ${i}` });
    }
    await uno.sincronizar();
    expect(await uno.almacen.letras.listar()).toHaveLength(5);
    // Tres de letras y una de cada uno de los otros cuatro recursos.
    expect(servidor.paginasServidas).toBe(7);

    uno.novedades.length = 0;
    servidor.escribir('letras', LETRA_ID, LETRA);
    await uno.sincronizar();
    expect(servidor.paginasServidas).toBe(12);
    expect(uno.novedades.map(({ id }) => id)).toEqual([LETRA_ID]);
  });

  it('si se corta a mitad de la lectura, retoma desde la última página escrita', async () => {
    servidor.registrosPorPagina = 1;
    servidor.escribir('libretas', LIBRETA_ID, LIBRETA);
    servidor.escribir('letras', LETRA_ID, LETRA);
    servidor.escribir('letras', OTRA_LETRA_ID, LETRA);
    const traer = servidor.traer.bind(servidor);
    let paginas = 0;
    servidor.traer = (recurso, desde) => {
      paginas += 1;
      if (paginas === 3) servidor.falla = 'antes';
      return traer(recurso, desde);
    };
    await expect(uno.sincronizar()).rejects.toThrow('Sin conexión');
    expect(await uno.almacen.letras.listar()).toHaveLength(1);
    await uno.sincronizar();
    expect(await uno.almacen.letras.listar()).toHaveLength(2);
    expect(uno.novedades).toHaveLength(3);
  });

  it('reparte más de 50 cambios en varios envíos', async () => {
    await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    for (let i = 0; i < 120; i += 1) {
      await uno.almacen.letras.guardar(crypto.randomUUID(), { ...LETRA, titulo: `Letra ${i}` });
    }
    await uno.sincronizar();
    const deLetras = servidor.envios.filter(({ recurso }) => recurso === 'letras');
    expect(deLetras.map(({ cambios }) => cambios.length)).toEqual([50, 50, 20]);
    expect(await uno.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
  });
});

describe('fallos de red y de sesión', () => {
  it('tras perderse la respuesta reenvía el cambio idéntico y no lo duplica', async () => {
    await emparejar();
    await uno.escribirTexto('primero');
    servidor.envios.length = 0;
    servidor.falla = 'despues';
    await expect(uno.sincronizar()).rejects.toThrow('Sin conexión');
    // Lo que se escribe mientras tanto no altera el reenvío.
    await uno.escribirTexto('segundo');
    await uno.sincronizar();

    const [perdido, reenviado, siguiente] = servidor.envios;
    expect(reenviado).toEqual(perdido);
    expect(siguiente?.cambios[0]).toMatchObject({ versionConocida: 2, datos: { texto: 'segundo' } });
    expect(servidor.textos()).toEqual(['segundo']);
    expect(await uno.textos()).toEqual(['segundo']);
  });

  it('un 401 detiene el ciclo sin tocar los datos ni la cola', async () => {
    await emparejar();
    await uno.escribirTexto('sin sesión');
    servidor.falla = 'sesion';
    await expect(uno.sincronizar()).rejects.toMatchObject({ estado: 401 });
    expect(await uno.textos()).toEqual(['sin sesión']);
    expect(await uno.resumen()).toEqual({ pendientes: 1, detenidos: 0 });

    servidor.falla = null;
    await uno.sincronizar();
    expect(servidor.textos()).toEqual(['sin sesión']);
  });

  it('lo escrito mientras el envío viaja sale después, sobre la versión confirmada', async () => {
    await emparejar();
    await uno.escribirTexto('enviado');
    servidor.alAtender = async () => {
      servidor.alAtender = () => Promise.resolve();
      await uno.escribirTexto('enviado y algo más');
    };
    await uno.sincronizar();
    expect(servidor.textos()).toEqual(['enviado y algo más']);
    expect(await uno.textos()).toEqual(['enviado y algo más']);
  });

  it('un registro que el servidor no admite no frena a los demás del envío', async () => {
    await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await uno.almacen.letras.guardar(LETRA_ID, LETRA);
    await uno.almacen.letras.guardar(OTRA_LETRA_ID, { ...LETRA, titulo: 'Otra' });
    servidor.idNoAdmitido = LETRA_ID;
    await uno.sincronizar();
    expect(servidor.datosDe('letras', OTRA_LETRA_ID)).not.toBeNull();
    expect(await uno.resumen()).toEqual({ pendientes: 1, detenidos: 1 });
    expect((await uno.almacen.letras.leer(LETRA_ID))?.datos).toEqual(LETRA);
  });
});

describe('copia en conflicto', () => {
  async function chocar(): Promise<void> {
    await emparejar();
    await uno.escribirTexto('versión de uno');
    await uno.sincronizar();
    await otro.escribirTexto('versión de otro');
    otro.novedades.length = 0;
  }

  it('conserva las dos letras en el navegador, en el servidor y en el otro navegador', async () => {
    await chocar();
    await otro.sincronizar();
    const ambas = ['versión de otro', 'versión de uno'];
    expect(await otro.textos()).toEqual(ambas);
    expect(servidor.textos()).toEqual(ambas);

    const letras = await otro.almacen.letras.listar();
    const original = letras.find(({ id }) => id === LETRA_ID);
    const copia = letras.find(({ id }) => id !== LETRA_ID);
    expect(original).toMatchObject({ pendiente: false, datos: { texto: 'versión de uno' } });
    expect(copia).toMatchObject({
      pendiente: false,
      datos: { texto: 'versión de otro', copiaDe: LETRA_ID, titulo: LETRA.titulo },
    });
    expect(otro.novedades).toContainEqual(
      expect.objectContaining({ id: LETRA_ID, copiaId: copia?.id }) as Novedad,
    );
    expect(await otro.resumen()).toEqual({ pendientes: 0, detenidos: 0 });

    await uno.sincronizar();
    expect(await uno.textos()).toEqual(ambas);
  });

  it('pide los datos que la respuesta omitió', async () => {
    await chocar();
    servidor.omiteDatos = true;
    await otro.sincronizar();
    expect(await otro.textos()).toEqual(['versión de otro', 'versión de uno']);
  });

  it('si se pierde la respuesta, al reenviar no aparece una segunda copia', async () => {
    await chocar();
    servidor.falla = 'despues';
    await expect(otro.sincronizar()).rejects.toThrow('Sin conexión');
    await otro.sincronizar();
    expect(await otro.textos()).toEqual(['versión de otro', 'versión de uno']);
    expect(servidor.textos()).toHaveLength(2);
  });

  it('lo escrito mientras el envío viaja continúa en la copia', async () => {
    await chocar();
    servidor.alAtender = async () => {
      servidor.alAtender = () => Promise.resolve();
      await otro.escribirTexto('versión de otro, y sigo');
    };
    await otro.sincronizar();
    expect(await otro.textos()).toEqual(['versión de otro, y sigo', 'versión de uno']);
    expect(servidor.textos()).toEqual(['versión de otro, y sigo', 'versión de uno']);
    const copia = (await otro.almacen.letras.listar()).find(({ id }) => id !== LETRA_ID);
    expect(copia?.datos.copiaDe).toBe(LETRA_ID);
  });

  it('si la otra parte borró la letra, lo escrito aquí queda en la copia', async () => {
    await emparejar();
    servidor.escribir('letras', LETRA_ID, null);
    await otro.escribirTexto('no me borres');
    await otro.sincronizar();
    expect(await otro.textos()).toEqual(['no me borres']);
    expect(servidor.textos()).toEqual(['no me borres']);
    expect(await otro.almacen.letras.leer(LETRA_ID)).toBeUndefined();
  });

  it('borrar una letra que cambió en otro dispositivo la conserva y lo informa', async () => {
    await chocar();
    await otro.almacen.letras.borrar(LETRA_ID);
    await otro.sincronizar();
    expect(await otro.textos()).toEqual(['versión de uno']);
    expect(otro.novedades).toMatchObject([{ id: LETRA_ID, recuperado: true }]);
    expect(await otro.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('lo que llega no pisa una letra con cambios sin subir', async () => {
    await chocar();
    // Solo la lectura: es lo que pasa si el cambio local aún no se pudo enviar.
    const { registros, cursor } = await servidor.traer('letras', 0);
    expect(await otro.almacen.sincronia.aplicar('letras', { registros, cursor })).toEqual([]);
    expect(await otro.textos()).toEqual(['versión de otro']);
  });
});

describe('conflicto que se fusiona', () => {
  it('en una libreta conserva las palabras de los dos lados y reenvía con otro idCambio', async () => {
    await emparejar();
    await uno.almacen.libretas.modificar(LIBRETA_ID, (datos) => ({
      nombre: 'Nombre de uno',
      pronunciaciones: [...datos.pronunciaciones, palabra('mar')],
    }));
    await uno.sincronizar();
    await otro.almacen.libretas.modificar(LIBRETA_ID, (datos) => ({
      ...datos,
      pronunciaciones: [...datos.pronunciaciones, palabra('paz')],
    }));
    servidor.envios.length = 0;
    await otro.sincronizar();

    const esperada = {
      nombre: 'Nombre de uno',
      pronunciaciones: [palabra('ya'), palabra('mar'), palabra('paz')],
    };
    expect(servidor.datosDe('libretas', LIBRETA_ID)).toEqual(esperada);
    expect((await otro.almacen.libretas.leer(LIBRETA_ID))?.datos).toEqual(esperada);
    const [primero, segundo] = servidor.envios.map(({ cambios }) => cambios[0]);
    expect(segundo?.idCambio).not.toBe(primero?.idCambio);
    expect(segundo?.versionConocida).toBe(2);
    expect(await otro.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('en los ajustes gana lo que cambió cada lado', async () => {
    await emparejar();
    await uno.almacen.ajustes.guardar(ID_DE_AJUSTES, { ...AJUSTES, perfil: 'caribeno' });
    await uno.sincronizar();
    await otro.almacen.ajustes.guardar(ID_DE_AJUSTES, { ...AJUSTES, alcanceVersos: 'todo' });
    await otro.sincronizar();
    const esperados = { ...AJUSTES, perfil: 'caribeno', alcanceVersos: 'todo' };
    expect(servidor.datosDe('ajustes', ID_DE_AJUSTES)).toEqual(esperados);
    expect((await otro.almacen.ajustes.leer(ID_DE_AJUSTES))?.datos).toEqual(esperados);
  });

  it('un navegador nuevo adopta los ajustes de la cuenta sin reenviar los suyos', async () => {
    servidor.escribir('ajustes', ID_DE_AJUSTES, { ...AJUSTES, perfil: 'castellano' });
    await uno.almacen.ajustes.guardar(ID_DE_AJUSTES, { ...AJUSTES, tolerancia: 'flexible' });
    await uno.sincronizar();
    expect((await uno.almacen.ajustes.leer(ID_DE_AJUSTES))?.datos.perfil).toBe('castellano');
    expect(servidor.envios).toHaveLength(1);
  });

  it('una libreta borrada en otro lado revive si aquí se editó', async () => {
    await emparejar();
    servidor.escribir('libretas', LIBRETA_ID, null);
    await otro.almacen.libretas.modificar(LIBRETA_ID, (datos) => ({ ...datos, nombre: 'Mía' }));
    await otro.sincronizar();
    expect(servidor.datosDe('libretas', LIBRETA_ID)).toMatchObject({ nombre: 'Mía' });
  });
});

describe('rechazos', () => {
  it('libreta_inexistente: recupera la libreta y no pierde la letra', async () => {
    await emparejar();
    servidor.escribir('libretas', LIBRETA_ID, null);
    await otro.escribirTexto('sigo aquí');
    await otro.sincronizar();
    expect(servidor.datosDe('libretas', LIBRETA_ID)).toEqual(LIBRETA);
    expect(servidor.textos()).toEqual(['sigo aquí']);
    expect(await otro.textos()).toEqual(['sigo aquí']);
    expect((await otro.almacen.libretas.listar()).map(({ id }) => id)).toEqual([LIBRETA_ID]);
    await otro.sincronizar();
    expect(await otro.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('una libreta borrada en otro lado se conserva si tiene letras sin subir', async () => {
    await emparejar();
    servidor.escribir('libretas', LIBRETA_ID, null);
    await otro.escribirTexto('sin subir');
    const { registros, cursor } = await servidor.traer('libretas', 0);
    await otro.almacen.sincronia.aplicar('libretas', { registros, cursor });
    expect(await otro.almacen.libretas.leer(LIBRETA_ID)).toMatchObject({ pendiente: true, version: 2 });
  });

  it('cambio_reutilizado: lo envía de nuevo con otro idCambio', async () => {
    await emparejar();
    await uno.escribirTexto('nuevo');
    const [cambio] = await uno.almacen.cambios.tomar('letras');
    if (cambio === undefined) throw new Error('Falta el cambio');
    // Ese identificador ya se gastó con otro contenido.
    await servidor.enviar('letras', [{ ...cambio, id: OTRA_LETRA_ID, versionConocida: 0 }]);
    await uno.sincronizar();
    expect(servidor.datosDe('letras', LETRA_ID)).toMatchObject({ texto: 'nuevo' });
    expect(await uno.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('cuota_excedida: deja la letra aquí y no insiste hasta que algo cambie', async () => {
    servidor.maximoDeLetras = 1;
    await emparejar();
    await uno.almacen.letras.guardar(OTRA_LETRA_ID, { ...LETRA, titulo: 'De más' });
    await uno.sincronizar();
    expect(await uno.resumen()).toEqual({ pendientes: 1, detenidos: 1 });
    expect((await uno.almacen.letras.leer(OTRA_LETRA_ID))?.datos.titulo).toBe('De más');

    const enviados = servidor.envios.length;
    await uno.sincronizar();
    expect(servidor.envios).toHaveLength(enviados);

    servidor.maximoDeLetras = 2;
    await uno.almacen.sincronia.liberar();
    await uno.sincronizar();
    expect(servidor.datosDe('letras', OTRA_LETRA_ID)).toMatchObject({ titulo: 'De más' });
    expect(await uno.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('editar una letra detenida vuelve a intentarlo', async () => {
    servidor.maximoDeLetras = 0;
    await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await uno.almacen.letras.guardar(LETRA_ID, LETRA);
    await uno.sincronizar();
    servidor.maximoDeLetras = 1;
    await uno.escribirTexto('otra vez');
    await uno.sincronizar();
    expect(servidor.textos()).toEqual(['otra vez']);
  });

  it('inexistente: lo que el servidor perdió se sube como nuevo', async () => {
    await emparejar();
    servidor.filas.delete(`letras:${LETRA_ID}`);
    await uno.escribirTexto('sigue vivo');
    await uno.sincronizar();
    expect(servidor.textos()).toEqual(['sigue vivo']);
  });

  it('inexistente: borrar lo que nunca subió no deja nada pendiente', async () => {
    await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    await uno.almacen.letras.guardar(LETRA_ID, LETRA);
    await uno.almacen.letras.borrar(LETRA_ID);
    await uno.sincronizar();
    expect(await uno.resumen()).toEqual({ pendientes: 0, detenidos: 0 });
    expect(await uno.textos()).toEqual([]);
  });
});

describe('sincronía del almacén', () => {
  it('deshacer una novedad la deja como si no hubiera llegado', async () => {
    await emparejar();
    servidor.escribir('letras', LETRA_ID, { ...LETRA, titulo: 'De fuera' });
    const { registros, cursor } = await servidor.traer('letras', 0);
    const [novedad] = await otro.almacen.sincronia.aplicar('letras', { registros, cursor });
    expect((await otro.almacen.letras.leer(LETRA_ID))?.datos.titulo).toBe('De fuera');
    await novedad?.deshacer();
    expect(await otro.almacen.letras.leer(LETRA_ID)).toMatchObject({ version: 1, datos: LETRA });

    await otro.escribirTexto('lo mío');
    await otro.sincronizar();
    expect(await otro.textos()).toEqual([LETRA.texto, 'lo mío'].toSorted());
  });

  it('una base anterior, sin cursores ni lo último conocido, sincroniza sin perder nada', async () => {
    const nombre = crypto.randomUUID();
    const vieja = await abrirBase(nombre, MIGRACIONES);
    const marcas = { version: 0, pendiente: true, eliminado: false, actualizadoEn: '2026-12-29T10:00:00.000Z' };
    const transaccion = vieja.transaction(['libretas', 'letras', 'cambios'], 'readwrite');
    transaccion.objectStore('libretas').put({ ...marcas, id: LIBRETA_ID, datos: LIBRETA });
    transaccion.objectStore('letras').put({ ...marcas, id: LETRA_ID, datos: LETRA });
    for (const [recurso, id] of [
      ['libretas', LIBRETA_ID],
      ['letras', LETRA_ID],
    ]) {
      transaccion.objectStore('cambios').add({ idCambio: crypto.randomUUID(), recurso, id, envio: null });
    }
    await new Promise((cumplir) => (transaccion.oncomplete = cumplir));
    vieja.close();

    const viejo = new Navegador(await abrirAlmacen({ nombre }));
    expect(await viejo.almacen.sincronia.leerCursor('letras')).toBe(0);
    await viejo.sincronizar();
    expect(servidor.datosDe('letras', LETRA_ID)).toEqual(LETRA);
    expect(await viejo.textos()).toEqual([LETRA.texto]);
  });

  it('un registro que esta app no sabe leer se omite sin frenar a los demás', async () => {
    const registros = [
      { id: OTRA_LETRA_ID, version: 1, actualizadoEn: '', eliminado: false, datos: { texto: 42 } },
      { id: LETRA_ID, version: 1, actualizadoEn: '', eliminado: false, datos: LETRA },
    ] as unknown as Parameters<typeof uno.almacen.sincronia.aplicar<'letras'>>[1]['registros'];
    await uno.almacen.sincronia.aplicar('letras', { registros, cursor: 9 });
    expect((await uno.almacen.letras.listar()).map(({ id }) => id)).toEqual([LETRA_ID]);
    expect(await uno.almacen.sincronia.leerCursor('letras')).toBe(9);
  });
});
