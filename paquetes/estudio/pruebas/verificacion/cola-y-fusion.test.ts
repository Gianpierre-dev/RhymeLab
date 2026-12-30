import 'fake-indexeddb/auto';
import { ID_DE_AJUSTES, type DatosDeLetra } from '@rhymelab/contratos';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apartarEscrituras, rescatarEscrituras } from '../../src/almacen/rescate';
import type { MotivoDeEspera } from '../../src/almacen/tipos';
import { LETRA, LETRA_ID, LIBRETA, LIBRETA_ID } from '../archivos-de-prueba';
import { DepositoEnMemoria } from '../ayudas';
import { ServidorFalso } from '../servidor-falso';
import { abrirNavegador, type Navegador } from './navegador';

const ESTIMULO_ID = '66666666-6666-4666-8666-666666666666';

let servidor: ServidorFalso;
let uno: Navegador;
let otro: Navegador;

beforeEach(async () => {
  servidor = new ServidorFalso();
  uno = await abrirNavegador(servidor);
  otro = await abrirNavegador(servidor);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Los dos tienen la libreta y la letra, sin nada pendiente. */
async function emparejar(): Promise<void> {
  await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await uno.almacen.letras.guardar(LETRA_ID, LETRA);
  await uno.sincronizar();
  await otro.sincronizar();
}

const escribir = ({ almacen }: Navegador, id: string, texto: string) =>
  almacen.letras.modificar(id, (datos) => ({ ...datos, texto }));
const textoDe = async ({ almacen }: Navegador, id: string) =>
  (await almacen.letras.leer(id))?.datos.texto;

/** Generador determinista (LCG), para que un fallo se pueda repetir. */
function crearAzar(semilla: number): (tope: number) => number {
  let estado = semilla;
  return (tope) => {
    estado = (Math.imul(estado, 1_103_515_245) + 12_345) & 0x7fffffff;
    return (estado >>> 8) % tope;
  };
}

describe('ningún texto escrito aquí se descarta', () => {
  it.each(Array.from({ length: 60 }, (_, i) => i + 1))(
    'con ediciones, borrados y cortes al azar (semilla %i)',
    async (semilla) => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      await emparejar();
      const azar = crearAzar(semilla);
      const llegaron = new Set<string>();
      const anotar = () => servidor.textos().forEach((texto) => llegaron.add(texto));
      /** Lo último que cada navegador escribió en cada letra y no borró él mismo. */
      const debidos = new Map<string, string>();
      let cuenta = 0;

      const operar = async (cual: number) => {
        const navegador = cual === 0 ? uno : otro;
        const letras = await navegador.almacen.letras.listar();
        const elegida = letras[azar(Math.max(1, letras.length))];
        if (elegida === undefined || azar(8) === 0) {
          const id = crypto.randomUUID();
          cuenta += 1;
          const texto = `nueva ${cuenta}`;
          await navegador.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
          await navegador.almacen.letras.guardar(id, { ...LETRA, texto });
          debidos.set(`${cual} ${id}`, texto);
        } else if (azar(6) === 0) {
          await navegador.almacen.letras.borrar(elegida.id);
          debidos.delete(`${cual} ${elegida.id}`);
        } else {
          cuenta += 1;
          await escribir(navegador, elegida.id, `editada ${cuenta}`);
          debidos.set(`${cual} ${elegida.id}`, `editada ${cuenta}`);
        }
      };

      for (let paso = 0; paso < 25; paso += 1) {
        const cual = azar(2);
        if (azar(3) > 0) {
          await operar(cual);
          continue;
        }
        // Mientras el envío viaja, a veces se sigue escribiendo.
        servidor.alAtender = async () => {
          anotar();
          if (azar(2) === 0) await operar(cual);
        };
        servidor.falla = ([null, null, 'antes', 'despues'] as const)[azar(4)] ?? null;
        await (cual === 0 ? uno : otro).sincronizar().catch(() => undefined);
        servidor.falla = null;
      }
      servidor.alAtender = () => Promise.resolve(anotar());
      for (let vuelta = 0; vuelta < 4; vuelta += 1) {
        await uno.sincronizar();
        await otro.sincronizar();
      }
      anotar();

      expect([...debidos.values()].filter((texto) => !llegaron.has(texto))).toEqual([]);
      const enServidor = servidor.textos();
      for (const navegador of [uno, otro]) {
        const textos = (await navegador.almacen.letras.listar()).map(({ datos }) => datos.texto);
        expect(textos.toSorted()).toEqual(enServidor);
        expect(await navegador.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
      }
    },
  );
});

describe('cambios que se cruzan', () => {
  it('confirmación perdida, edición y borrado después: gana el borrado y no queda nada', async () => {
    await emparejar();
    await escribir(uno, LETRA_ID, 'viaja');
    servidor.falla = 'despues';
    await expect(uno.sincronizar()).rejects.toThrow();
    await uno.almacen.letras.borrar(LETRA_ID);
    await uno.sincronizar();
    expect(servidor.textos()).toEqual([]);
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });

  it('un estímulo que se borra y se vuelve a guardar mientras el borrado choca conserva lo último', async () => {
    await uno.almacen.estimulos.guardar(ESTIMULO_ID, { modo: 'palabras', texto: 'uno' });
    await uno.sincronizar();
    servidor.escribir('estimulos', ESTIMULO_ID, { modo: 'palabras', texto: 'de otro' });
    await uno.almacen.estimulos.borrar(ESTIMULO_ID);
    servidor.alAtender = async () => {
      servidor.alAtender = () => Promise.resolve();
      // Otra pestaña lo tenía abierto y lo guarda.
      await uno.almacen.estimulos.guardar(ESTIMULO_ID, { modo: 'palabras', texto: 'lo último de aquí' });
    };
    await uno.sincronizar();
    await uno.sincronizar();
    expect((await uno.almacen.estimulos.leer(ESTIMULO_ID))?.datos.texto).toBe('lo último de aquí');
  });

  it.each([true, false])('conflictos de cada recurso con datosOmitidos = %s', async (omiteDatos) => {
    await emparejar();
    servidor.omiteDatos = omiteDatos;
    servidor.escribir('libretas', LIBRETA_ID, { ...LIBRETA, nombre: 'Allá' });
    servidor.escribir('letras', LETRA_ID, { ...LETRA, texto: 'allá' });
    servidor.escribir('estimulos', ESTIMULO_ID, { modo: 'palabras', texto: 'allá' });
    const ajustes = { perfil: 'caribeno', tolerancia: 'flexible', alcanceVersos: 8 } as const;
    servidor.escribir('ajustes', ID_DE_AJUSTES, ajustes);
    // Queda pendiente sin cambiar nada: debe valer el nombre nuevo.
    await uno.almacen.libretas.modificar(LIBRETA_ID, (datos) => datos);
    await escribir(uno, LETRA_ID, 'aquí');
    await uno.almacen.estimulos.guardar(ESTIMULO_ID, { modo: 'palabras', texto: 'aquí' });
    await uno.almacen.ajustes.guardar(ID_DE_AJUSTES, { ...ajustes, alcanceVersos: 4 });
    await uno.sincronizar();
    expect(servidor.textos()).toEqual(['allá', 'aquí']);
    expect(servidor.datosDe('libretas', LIBRETA_ID)?.nombre).toBe('Allá');
    expect(servidor.datosDe('estimulos', ESTIMULO_ID)?.texto).toBe('aquí');
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 0, detenidos: 0 });
  });
});

describe('rechazos', () => {
  const motivos: MotivoDeEspera[] = [
    'cambio_reutilizado',
    'libreta_inexistente',
    'letra_inexistente',
    'archivo_inexistente',
    'cuota_excedida',
    'datos_rechazados',
  ];
  it.each(motivos)('%s no toca la letra, ni lo escrito mientras viajaba', async (motivo) => {
    await emparejar();
    await escribir(uno, LETRA_ID, 'enviado');
    const [cambio] = await uno.almacen.cambios.tomar('letras');
    await escribir(uno, LETRA_ID, 'después');
    const { idCambio = '', id = '' } = cambio ?? {};
    await uno.almacen.sincronia.resolver('letras', {
      idCambio,
      id,
      estado: 'rechazado',
      motivo: motivo as Exclude<MotivoDeEspera, 'datos_rechazados'>,
    });
    expect(await textoDe(uno, LETRA_ID)).toBe('después');
    await uno.almacen.sincronia.liberar();
    await uno.sincronizar();
    expect(servidor.textos()).toEqual(['después']);
  });

  it('un 400 dentro de un lote detiene solo ese, y editarlo lo vuelve a intentar', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
    const ids = Array.from({ length: 8 }, () => crypto.randomUUID());
    for (const id of ids) await uno.almacen.letras.guardar(id, { ...LETRA, texto: id });
    servidor.idNoAdmitido = ids[3] ?? null;
    await uno.sincronizar();
    expect(servidor.textos()).toHaveLength(7);
    expect(await uno.almacen.sincronia.resumir()).toEqual({ pendientes: 1, detenidos: 1 });
    servidor.idNoAdmitido = null;
    await escribir(uno, ids[3] ?? '', 'corregida');
    await uno.sincronizar();
    expect(servidor.textos()).toContain('corregida');
  });
});

it('muchas letras enormes se reparten sin pasar de 2 MB ni de 50 por envío', async () => {
  await uno.almacen.libretas.guardar(LIBRETA_ID, LIBRETA);
  const datos: DatosDeLetra = { ...LETRA, texto: 'ñ'.repeat(100_000) };
  for (let i = 0; i < 60; i += 1) await uno.almacen.letras.guardar(crypto.randomUUID(), datos);
  await uno.sincronizar();
  expect(servidor.textos()).toHaveLength(60);
  for (const { cambios } of servidor.envios) {
    expect(cambios.length).toBeLessThanOrEqual(50);
    expect(new TextEncoder().encode(JSON.stringify({ cambios })).length).toBeLessThanOrEqual(2_097_152);
  }
});

describe('reloj del dispositivo que retrocede', () => {
  const contenido = { texto: 'lo último que escribí', rimasManuales: [], acentosForzados: [] };
  const escritura = { recurso: 'letras', id: LETRA_ID, contenido } as const;

  it('no cambia quién gana al sincronizar', async () => {
    await emparejar();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2020-01-01T00:00:00Z') });
    await escribir(uno, LETRA_ID, 'con el reloj atrasado');
    await uno.sincronizar();
    expect(servidor.textos()).toEqual(['con el reloj atrasado']);
  });

  it('lo apartado al cerrar no se descarta si el reloj se corrigió hacia atrás', async () => {
    await uno.almacen.letras.guardar(LETRA_ID, LETRA);
    const deposito = new DepositoEnMemoria();
    // El equipo se puso en hora cinco minutos atrás y luego se cerró la pestaña.
    apartarEscrituras(deposito, 'p', [escritura], Date.now() - 5 * 60_000);
    await rescatarEscrituras(deposito, uno.almacen);
    expect(await textoDe(uno, LETRA_ID)).toBe('lo último que escribí');
  });
});
