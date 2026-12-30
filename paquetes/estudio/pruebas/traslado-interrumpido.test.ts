import 'fake-indexeddb/auto';
import { ID_DE_AJUSTES, type DatosDeAjuste } from '@rhymelab/contratos';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirAlmacen } from '../src/almacen/almacen-indexeddb';
import type { Almacen } from '../src/almacen/tipos';
import { resolverTraslado } from '../src/cuenta/apertura';
import { guardarCuenta, leerCuenta, leerPorTrasladar } from '../src/cuenta/cuenta-guardada';
import { terminarTraslado, trasladar } from '../src/cuenta/traslado';
import {
  LETRA,
  LETRA_ID,
  LIBRETA,
  LIBRETA_ID,
  PISTA,
  PISTA_ID,
  TOMA,
  TOMA_ID,
} from './archivos-de-prueba';
import { DepositoEnMemoria } from './ayudas';
import { leerCrudas, ponerCruda } from './verificacion/navegador';

const OTRA_LETRA_ID = '44444444-4444-4444-8444-444444444444';
const SIN_ESTRENO = { conEstreno: false } as const;
const AJUSTES: DatosDeAjuste = { perfil: 'caribeno', tolerancia: 'flexible', alcanceVersos: 8 };

let nombreDelOrigen: string;
let nombreDelDestino: string;
let origen: Almacen;
let destino: Almacen;

const textosDe = async (almacen: Almacen) =>
  (await almacen.letras.listar()).map(({ datos }) => datos.texto);
const escribir = (almacen: Almacen, texto: string) =>
  almacen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, texto }));

/** Deja pasar las primeras operaciones sobre la base y corta las demás, como al cerrar la pestaña. */
function cortarTras(almacen: Almacen, permitidas: number): void {
  const operar = almacen.operar.bind(almacen);
  let hechas = 0;
  vi.spyOn(almacen, 'operar').mockImplementation((...argumentos) => {
    hechas += 1;
    return hechas > permitidas ? Promise.reject(new Error('cortado')) : operar(...argumentos);
  });
}

/** Lo copiado llegó entero, pero el origen no se vació ni dio tiempo a retirarlo. */
async function cortarAntesDeVaciar(): Promise<void> {
  cortarTras(origen, 1);
  cortarTras(destino, 2);
  await expect(trasladar(origen, destino, SIN_ESTRENO)).rejects.toThrow('cortado');
  vi.restoreAllMocks();
}

beforeEach(async () => {
  nombreDelOrigen = crypto.randomUUID();
  nombreDelDestino = crypto.randomUUID();
  origen = await abrirAlmacen({ nombre: nombreDelOrigen });
  destino = await abrirAlmacen({ nombre: nombreDelDestino });
  await origen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await origen.letras.guardar(LETRA_ID, LETRA);
  await origen.pistas.guardar(PISTA_ID, PISTA);
  await origen.tomas.guardar(TOMA_ID, TOMA);
});
afterEach(() => void vi.restoreAllMocks());

describe('copia que falla a la mitad', () => {
  it.each([1, 3, 6])('si falla la escritura %i, en la cuenta no queda nada', async (cual) => {
    const poner = Reflect.get(IDBObjectStore.prototype, 'put') as (
      this: IDBObjectStore,
      ...argumentos: unknown[]
    ) => IDBRequest<IDBValidKey>;
    let puestas = 0;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...argumentos
    ) {
      puestas += 1;
      if (puestas === cual) throw new DOMException('Lleno', 'QuotaExceededError');
      return poner.apply(this, argumentos);
    });
    await expect(trasladar(origen, destino, SIN_ESTRENO)).rejects.toThrow('Lleno');
    vi.restoreAllMocks();

    for (const tienda of ['libretas', 'letras', 'pistas', 'tomas', 'cambios', 'dispositivo']) {
      expect(await leerCrudas(nombreDelDestino, tienda)).toEqual([]);
    }
    expect(await textosDe(origen)).toEqual([LETRA.texto]);
    expect(await origen.tomas.listar()).toHaveLength(1);
  });
});

describe('copia completa, pero cortada antes de vaciar el origen', () => {
  it('queda marcada, y al abrir la cuenta se retira', async () => {
    await cortarAntesDeVaciar();
    destino.cerrar();
    destino = await abrirAlmacen({ nombre: nombreDelDestino });
    expect(await destino.hayTrasladoSinTerminar()).toBe(true);
    await terminarTraslado(origen, destino);
    expect(await destino.hayTrasladoSinTerminar()).toBe(false);
    expect(await destino.letras.listar()).toEqual([]);
    expect(await destino.tomas.listar()).toEqual([]);
    expect(await destino.cambios.tomar('letras')).toEqual([]);
    expect(await destino.leerDispositivo()).toEqual({});
    expect(await textosDe(origen)).toEqual([LETRA.texto]);
  });

  it('ingresar después con otra cuenta no deja nada en la primera', async () => {
    await cortarAntesDeVaciar();
    const deOtra = await abrirAlmacen({ nombre: crypto.randomUUID() });
    await trasladar(origen, deOtra, SIN_ESTRENO);
    await terminarTraslado(origen, destino);
    expect(await textosDe(deOtra)).toEqual([LETRA.texto]);
    expect(await destino.letras.listar()).toEqual([]);
  });

  it('repetirlo con la misma cuenta lleva lo último y no duplica', async () => {
    await cortarAntesDeVaciar();
    await escribir(origen, 'seguí');
    await trasladar(origen, destino, SIN_ESTRENO);
    expect(await textosDe(destino)).toEqual(['seguí']);
    expect(await origen.letras.listar()).toEqual([]);
  });

  it('lo que la cuenta ya tenía vuelve a como estaba', async () => {
    await destino.libretas.guardar(LIBRETA_ID, { ...LIBRETA, nombre: 'De la cuenta' });
    await destino.recordar({ letraAbierta: OTRA_LETRA_ID });
    await cortarAntesDeVaciar();
    await terminarTraslado(origen, destino);
    expect((await destino.libretas.leer(LIBRETA_ID))?.datos.nombre).toBe('De la cuenta');
    expect(await destino.cambios.tomar('libretas')).toHaveLength(1);
    expect(await destino.leerDispositivo()).toEqual({ letraAbierta: OTRA_LETRA_ID });
  });

  it('lo que se editó en la cuenta después del corte no se retira', async () => {
    await cortarAntesDeVaciar();
    await new Promise((cumplir) => setTimeout(cumplir, 5));
    await escribir(destino, 'editada en la cuenta');
    await terminarTraslado(origen, destino);
    expect(await textosDe(destino)).toEqual(['editada en la cuenta']);
  });
});

it('si se cortó con el origen ya vacío, lo de la cuenta se conserva', async () => {
  // Leer lo anterior, copiar; quitar la marca es lo que ya no alcanza a hacer.
  cortarTras(destino, 2);
  const aviso = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await trasladar(origen, destino, SIN_ESTRENO);
  expect(aviso).toHaveBeenCalledTimes(1);
  vi.restoreAllMocks();
  expect(await destino.hayTrasladoSinTerminar()).toBe(true);
  await terminarTraslado(origen, destino);
  expect(await destino.hayTrasladoSinTerminar()).toBe(false);
  expect(await textosDe(destino)).toEqual([LETRA.texto]);
  expect(await destino.tomas.listar()).toHaveLength(1);
});

describe('al volver a abrir la cuenta', () => {
  const USUARIO = { id: LIBRETA_ID, nombre: 'Ana', email: 'ana@prueba.test' };

  beforeEach(() => vi.stubGlobal('navigator', {}));
  afterEach(() => void vi.unstubAllGlobals());

  it('si se cerró justo después de recordarla, el traslado se hace entonces', async () => {
    const deposito = new DepositoEnMemoria();
    guardarCuenta(deposito, USUARIO, SIN_ESTRENO);
    await resolverTraslado(destino, deposito, USUARIO.id, nombreDelOrigen);
    expect(await textosDe(destino)).toEqual([LETRA.texto]);
    expect(await origen.letras.listar()).toEqual([]);
    expect(leerCuenta(deposito)).toEqual(USUARIO);
    expect(leerPorTrasladar(deposito)).toBeNull();
  });

  it('si se cortó con la copia hecha, no duplica nada', async () => {
    const deposito = new DepositoEnMemoria();
    guardarCuenta(deposito, USUARIO, SIN_ESTRENO);
    await cortarAntesDeVaciar();
    await resolverTraslado(destino, deposito, USUARIO.id, nombreDelOrigen);
    expect(await textosDe(destino)).toEqual([LETRA.texto]);
    expect(await destino.hayTrasladoSinTerminar()).toBe(false);
  });

  it('sin traslado pedido, retira lo copiado a medias y no trae nada', async () => {
    const deposito = new DepositoEnMemoria();
    guardarCuenta(deposito, USUARIO);
    await cortarAntesDeVaciar();
    await resolverTraslado(destino, deposito, USUARIO.id, nombreDelOrigen);
    expect(await destino.letras.listar()).toEqual([]);
    expect(await textosDe(origen)).toEqual([LETRA.texto]);
  });

  it('el pedido de otra cuenta no cuenta', async () => {
    const deposito = new DepositoEnMemoria();
    guardarCuenta(deposito, USUARIO, SIN_ESTRENO);
    await resolverTraslado(destino, deposito, OTRA_LETRA_ID, nombreDelOrigen);
    expect(await destino.letras.listar()).toEqual([]);
    expect(leerPorTrasladar(deposito)).toEqual(SIN_ESTRENO);
  });
});

it('una letra de la cuenta con el mismo identificador y otro texto queda en una copia', async () => {
  await destino.letras.guardar(LETRA_ID, { ...LETRA, texto: 'editada en la cuenta' });
  await trasladar(origen, destino, SIN_ESTRENO);
  expect((await destino.letras.leer(LETRA_ID))?.datos.texto).toBe(LETRA.texto);
  expect((await textosDe(destino)).toSorted()).toEqual(['editada en la cuenta', LETRA.texto]);
});

describe('el origen solo pierde lo que quedó en el destino', () => {
  it('lo escrito en otra pestaña durante la copia también llega', async () => {
    const operar = destino.operar.bind(destino);
    let copias = 0;
    vi.spyOn(destino, 'operar').mockImplementation(async (...argumentos) => {
      const resultado = await operar(...argumentos);
      copias += 1;
      if (copias === 2) {
        await new Promise((cumplir) => setTimeout(cumplir, 5));
        await escribir(origen, 'escrito en medio');
        await origen.letras.guardar(OTRA_LETRA_ID, { ...LETRA, texto: 'nueva en medio' });
      }
      return resultado;
    });
    await trasladar(origen, destino, SIN_ESTRENO);
    expect((await textosDe(destino)).toSorted()).toEqual(['escrito en medio', 'nueva en medio']);
    expect(await origen.letras.listar()).toEqual([]);
  });

  it('los ajustes que la cuenta no adopta se quedan, listos para otra', async () => {
    await origen.ajustes.guardar(ID_DE_AJUSTES, AJUSTES);
    await destino.ajustes.guardar(ID_DE_AJUSTES, { ...AJUSTES, perfil: 'castellano' });
    await trasladar(origen, destino, SIN_ESTRENO);
    expect((await origen.ajustes.leer(ID_DE_AJUSTES))?.datos).toEqual(AJUSTES);
  });

  it('una fila dañada llega tal cual y no impide subir las demás', async () => {
    const danada = {
      id: OTRA_LETRA_ID,
      version: 0,
      pendiente: true,
      eliminado: false,
      actualizadoEn: '2026-12-01T00:00:00.000Z',
      datos: { ...LETRA, titulo: 7 },
    };
    await ponerCruda(nombreDelOrigen, 'letras', danada);
    await trasladar(origen, destino, SIN_ESTRENO);
    expect(await leerCrudas(nombreDelDestino, 'letras')).toContainEqual(danada);
    expect(await leerCrudas(nombreDelOrigen, 'letras')).toEqual([]);
    expect((await destino.cambios.tomar('letras')).map(({ id }) => id)).toEqual([LETRA_ID]);
  });
});
