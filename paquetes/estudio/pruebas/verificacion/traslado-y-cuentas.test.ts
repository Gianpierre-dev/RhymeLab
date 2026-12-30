import 'fake-indexeddb/auto';
import type { Usuario } from '@rhymelab/contratos';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirAlmacen, nombreDeLaBase } from '../../src/almacen/almacen-indexeddb';
import type { Almacen } from '../../src/almacen/tipos';
import { entrar, salir } from '../../src/cuenta/acceso';
import { trasladar } from '../../src/cuenta/traslado';
import {
  LETRA,
  LETRA_ID,
  LIBRETA,
  LIBRETA_ID,
  PISTA,
  PISTA_ID,
  TOMA,
  TOMA_ID,
} from '../archivos-de-prueba';
import { leerCrudas, ponerCruda } from './navegador';

type Copia = Parameters<typeof entrar>[1];
type Cuenta = Parameters<typeof entrar>[2];

const usuarioNuevo = (nombre: string): Usuario => ({
  id: crypto.randomUUID(),
  nombre,
  email: `${nombre}@prueba.test`,
});
const INGRESO = { ruta: '/api/ingreso', datos: { email: 'a@prueba.test', contrasena: 'una-clave-larga' } } as const;

let nombre: string;
let origen: Almacen;
let recargas: number;
const abiertos: Almacen[] = [];

async function abrir(cual: string): Promise<Almacen> {
  const almacen = await abrirAlmacen({ nombre: cual });
  abiertos.push(almacen);
  return almacen;
}

/** Lo que `entrar` usa de la copia local: la base abierta, sin nada en espera. */
const copiaDe = (almacen: Almacen) =>
  ({
    guardarTodo: () => Promise.resolve(),
    conTodoGuardado: (tarea: (almacen: Almacen) => Promise<void>) => tarea(almacen),
  }) as unknown as Copia;

const cuentaDe = (usuario: Usuario | null, recordar: (usuario: Usuario | null) => void) =>
  ({ usuario, recordar, sincronizarYa: () => undefined }) as unknown as Cuenta;

const responder = (cuerpo: unknown, estado = 200) =>
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json(cuerpo, { status: estado })));

beforeEach(async () => {
  nombre = crypto.randomUUID();
  origen = await abrir(nombre);
  recargas = 0;
  vi.stubGlobal('location', { reload: () => (recargas += 1) });
  vi.stubGlobal('navigator', {});
  await origen.libretas.guardar(LIBRETA_ID, LIBRETA);
  await origen.letras.guardar(LETRA_ID, LETRA);
  await origen.pistas.guardar(PISTA_ID, PISTA);
  await origen.tomas.guardar(TOMA_ID, TOMA);
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const almacen of abiertos.splice(0)) almacen.cerrar();
});

describe('ingresar', () => {
  it('lleva todo a la cuenta, la recuerda y recarga', async () => {
    const ana = usuarioNuevo('ana');
    let recordada: Usuario | null = null;
    responder({ usuario: ana });
    await entrar(INGRESO, copiaDe(origen), cuentaDe(null, (usuario) => (recordada = usuario)));
    expect(recordada).toMatchObject({ id: ana.id });
    expect(recargas).toBe(1);
    const suya = await abrir(nombreDeLaBase(ana.id));
    expect(await suya.letras.listar()).toHaveLength(1);
    expect(await suya.tomas.listar()).toHaveLength(1);
    expect(await origen.letras.listar()).toEqual([]);
  });

  it('con credenciales malas no toca nada', async () => {
    responder({ error: { codigo: 'credenciales_invalidas', mensaje: 'No.', detalles: [] } }, 401);
    await expect(entrar(INGRESO, copiaDe(origen), cuentaDe(null, () => undefined))).rejects.toThrow();
    expect(await origen.letras.listar()).toHaveLength(1);
    expect(recargas).toBe(0);
  });

  it('si no se puede recordar la cuenta, lo hecho sin cuenta sigue a la vista', async () => {
    const ana = usuarioNuevo('ana');
    responder({ usuario: ana });
    const cuenta = cuentaDe(null, () => {
      throw new DOMException('Lleno', 'QuotaExceededError');
    });
    await expect(entrar(INGRESO, copiaDe(origen), cuenta)).rejects.toThrow();
    expect(recargas).toBe(0);
    // La app sigue sin cuenta, sobre esta misma base.
    expect(await origen.letras.listar()).toHaveLength(1);
  });

  it('con una cuenta abierta, ingresar con otra no mezcla sus datos', async () => {
    const [ana, beto] = [usuarioNuevo('ana'), usuarioNuevo('beto')];
    responder({ usuario: beto });
    await entrar(INGRESO, copiaDe(origen), cuentaDe(ana, () => undefined));
    expect(recargas).toBe(1);
    expect(await (await abrir(nombreDeLaBase(beto.id))).letras.listar()).toEqual([]);
    expect(await origen.letras.listar()).toHaveLength(1);
  });

  it('salir no vacía la base de la cuenta, y si el servidor no responde no sale', async () => {
    const ana = usuarioNuevo('ana');
    const recordados: (Usuario | null)[] = [];
    const cuenta = cuentaDe(ana, (usuario) => recordados.push(usuario));
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('sin red')));
    await expect(salir(copiaDe(origen), cuenta)).rejects.toThrow();
    expect(recordados).toEqual([]);
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 204 })));
    await salir(copiaDe(origen), cuenta);
    expect(recordados).toEqual([null]);
    expect(await origen.letras.listar()).toHaveLength(1);
  });
});

describe('trasladar', () => {
  it('repetirlo tras un corte a la mitad no duplica ni pierde, y lleva lo último', async () => {
    const destino = await abrir(crypto.randomUUID());
    const cortado = Object.create(destino, {
      pistas: { value: { guardar: () => Promise.reject(new DOMException('Lleno', 'QuotaExceededError')) } },
    }) as Almacen;
    await expect(trasladar(origen, cortado, { conEstreno: false })).rejects.toThrow();
    expect(await origen.letras.listar()).toHaveLength(1);
    await origen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, texto: 'seguí' }));
    await trasladar(origen, destino, { conEstreno: false });
    expect((await destino.letras.listar()).map(({ datos }) => datos.texto)).toEqual(['seguí']);
    expect(await destino.tomas.listar()).toHaveLength(1);
  });

  it('cortado hacia una cuenta y repetido hacia otra: la primera no se queda con nada', async () => {
    const [deAna, deBeto] = [await abrir(crypto.randomUUID()), await abrir(crypto.randomUUID())];
    const cortado = Object.create(deAna, {
      pistas: { value: { guardar: () => Promise.reject(new DOMException('Lleno', 'QuotaExceededError')) } },
    }) as Almacen;
    await expect(trasladar(origen, cortado, { conEstreno: false })).rejects.toThrow();
    await trasladar(origen, deBeto, { conEstreno: false });
    expect(await deBeto.letras.listar()).toHaveLength(1);
    expect(await deAna.letras.listar()).toEqual([]);
  });

  it('no destruye un registro que esta versión no puede leer', async () => {
    const danada = { ...LETRA, texto: 'mi mejor letra', titulo: 7 };
    await ponerCruda(nombre, 'letras', {
      id: 'aaaaaaaa-1111-4111-8111-111111111111',
      version: 0,
      pendiente: true,
      eliminado: false,
      actualizadoEn: '2026-12-01T00:00:00.000Z',
      datos: danada,
    });
    const nombreDelDestino = crypto.randomUUID();
    await trasladar(origen, await abrir(nombreDelDestino), { conEstreno: false });
    const quedan = [
      ...(await leerCrudas(nombre, 'letras')),
      ...(await leerCrudas(nombreDelDestino, 'letras')),
    ];
    expect(JSON.stringify(quedan)).toContain('mi mejor letra');
  });
});
