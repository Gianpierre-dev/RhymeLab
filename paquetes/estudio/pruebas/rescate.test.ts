import 'fake-indexeddb/auto';
import { ID_DE_AJUSTES, type DatosDeLetra } from '@rhymelab/contratos';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirAlmacen } from '../src/almacen/almacen-indexeddb';
import type { Escritura } from '../src/almacen/escrituras';
import { apartarEscrituras, rescatarEscrituras, type Deposito } from '../src/almacen/rescate';
import type { Almacen } from '../src/almacen/tipos';

const LIBRETA_ID = '11111111-1111-4111-8111-111111111111';
const LETRA_ID = '33333333-3333-4333-8333-333333333333';
const LETRA: DatosDeLetra = {
  libretaId: LIBRETA_ID,
  titulo: 'Estreno',
  texto: 'guardado',
  rimasManuales: [],
  acentosForzados: [],
  copiaDe: null,
};
const HORA = 3_600_000;

class DepositoEnMemoria implements Deposito {
  readonly #valores = new Map<string, string>();
  get length() {
    return this.#valores.size;
  }
  key(indice: number) {
    return [...this.#valores.keys()][indice] ?? null;
  }
  getItem(clave: string) {
    return this.#valores.get(clave) ?? null;
  }
  setItem(clave: string, valor: string) {
    this.#valores.set(clave, valor);
  }
  removeItem(clave: string) {
    this.#valores.delete(clave);
  }
}

const letraCon = (texto: string, id = LETRA_ID): Escritura => ({
  recurso: 'letras',
  id,
  contenido: {
    texto,
    rimasManuales: [],
    acentosForzados: [{ inicio: 0, fin: texto.length, tonica: 0 }],
  },
});

let almacen: Almacen;
let deposito: DepositoEnMemoria;
const textoGuardado = async () => (await almacen.letras.leer(LETRA_ID))?.datos.texto;

beforeEach(async () => {
  almacen = await abrirAlmacen({ nombre: crypto.randomUUID() });
  deposito = new DepositoEnMemoria();
  await almacen.letras.guardar(LETRA_ID, LETRA);
});
afterEach(() => void vi.restoreAllMocks());

describe('rescate al cerrar la pestaña', () => {
  it('recupera el último cambio con sus rangos y lo quita del depósito', async () => {
    apartarEscrituras(deposito, 'p1', [letraCon('último cambio')], Date.now());
    await rescatarEscrituras(deposito, almacen);
    expect((await almacen.letras.leer(LETRA_ID))?.datos).toEqual({
      ...LETRA,
      texto: 'último cambio',
      acentosForzados: [{ inicio: 0, fin: 13, tonica: 0 }],
    });
    expect(deposito.length).toBe(0);
  });

  it('recupera todo lo que estaba pendiente, de varias pestañas', async () => {
    const datos = { perfil: 'caribeno', tolerancia: 'flexible', alcanceVersos: 8 } as const;
    apartarEscrituras(deposito, 'p1', [letraCon('uno')], Date.now());
    apartarEscrituras(
      deposito,
      'p2',
      [{ recurso: 'ajustes', id: ID_DE_AJUSTES, datos }],
      Date.now(),
    );
    await rescatarEscrituras(deposito, almacen);
    expect(await textoGuardado()).toBe('uno');
    expect((await almacen.ajustes.leer(ID_DE_AJUSTES))?.datos).toEqual(datos);
  });

  it('sin nada pendiente no deja rastro y borra lo que esa pestaña apartó antes', () => {
    apartarEscrituras(deposito, 'p1', [letraCon('viejo')], Date.now());
    apartarEscrituras(deposito, 'p2', [letraCon('ajeno')], Date.now());
    apartarEscrituras(deposito, 'p1', [], Date.now());
    expect(deposito.length).toBe(1);
  });

  it('no pisa algo guardado después', async () => {
    apartarEscrituras(deposito, 'p1', [letraCon('viejo')], Date.now() - HORA);
    await rescatarEscrituras(deposito, almacen);
    expect(await textoGuardado()).toBe('guardado');
    expect(deposito.length).toBe(0);
  });

  it('sí gana a un guardado que terminaba en ese mismo momento', async () => {
    apartarEscrituras(deposito, 'p1', [letraCon('último')], Date.now() - 200);
    await rescatarEscrituras(deposito, almacen);
    expect(await textoGuardado()).toBe('último');
  });

  it('ante un rescate ilegible avisa, lo conserva y sigue con los demás', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    apartarEscrituras(deposito, 'p1', [letraCon('x')], Date.now());
    deposito.setItem(deposito.key(0) ?? '', '{roto');
    apartarEscrituras(deposito, 'p2', [letraCon('sano')], Date.now());
    await rescatarEscrituras(deposito, almacen);
    expect(await textoGuardado()).toBe('sano');
    expect(deposito.length).toBe(1);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('no toca claves ajenas del depósito', async () => {
    deposito.setItem('otra-cosa', '{roto');
    await rescatarEscrituras(deposito, almacen);
    expect(deposito.getItem('otra-cosa')).toBe('{roto');
  });

  it('un depósito lleno no interrumpe el cierre', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(deposito, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => apartarEscrituras(deposito, 'p1', [letraCon('x')], Date.now())).not.toThrow();
    expect(error).toHaveBeenCalledTimes(1);
  });
});
